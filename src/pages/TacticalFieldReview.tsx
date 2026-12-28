import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useSettings } from '../SettingsProvider'
import {
  buildTacticalFieldCandidates,
  isTacticalFieldCandidate,
  mergeTacticalFieldCandidates,
  toTacticalFieldReferences,
  type TacticalFieldCandidate,
} from '../analysis/tacticalFieldReview'
import {
  createTacticalBlindReviewPacket,
  createTacticalBlindReviewResponseTemplate,
  importTacticalBlindReviewResponse,
  type TacticalBlindReviewExport,
} from '../analysis/tacticalBlindReviewExchange'
import { calculateTacticalFieldMetrics } from '../analysis/tacticalFieldMetrics'
import { isEligibleForFieldMetrics, resolveFieldReviewConsensus } from '../analysis/endgameReviewConsensus'
import { Board } from '../components/Board'
import { loadGames } from '../data/games'
import { loadTacticalFieldReview, saveTacticalFieldReview } from '../data/tacticalFieldReview'

const PACKET_KEY = 'tempo.tactical-blind-review-packet'

function downloadJson(value: unknown, filename: string): void {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}

export function TacticalFieldReview() {
  const { s } = useSettings()
  const fr = s.lang === 'fr'
  const [items, setItems] = useState<TacticalFieldCandidate[]>(() => loadTacticalFieldReview())
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  const metrics = useMemo(
    () => calculateTacticalFieldMetrics(toTacticalFieldReferences(items)),
    [items],
  )[0]
  const eligible = items.filter((item) => item.fieldConsensus && isEligibleForFieldMetrics(item.fieldConsensus)).length
  const disagreements = items.filter((item) => {
    if (!item.fieldConsensus || !isEligibleForFieldMetrics(item.fieldConsensus)) return false
    return item.detectorPrediction !== (item.fieldConsensus.label === 'positive')
  })
  const gamesWithAnalysis = loadGames().filter((game) => Array.isArray(game.allMoves) && game.allMoves.length > 0).length
  const loadSavedExport = (): TacticalBlindReviewExport => {
    const text = localStorage.getItem(PACKET_KEY)
    if (!text) throw new Error(fr ? 'Aucun dossier aveugle enregistré. Exporte d’abord un dossier.' : 'No saved blind packet. Export a packet first.')
    const saved = JSON.parse(text) as TacticalBlindReviewExport
    if (!saved.packet || saved.packet.format !== 'tempo-blind-tactical-review'
      || !saved.candidateIdsByPositionId || typeof saved.candidateIdsByPositionId !== 'object') {
      throw new Error(fr ? 'Le dossier aveugle local est invalide.' : 'The saved blind packet is invalid.')
    }
    return saved
  }

  const generate = async () => {
    setBusy(true)
    setMessage('')
    try {
      const generated = await buildTacticalFieldCandidates(loadGames(), 60)
      const merged = mergeTacticalFieldCandidates(generated, items)
      await saveTacticalFieldReview(merged)
      setItems(merged)
      setMessage(fr
        ? `${generated.length} positions candidates extraites (${generated.filter((item) => item.detectorPrediction).length} détectées, ${generated.filter((item) => !item.detectorPrediction).length} non détectées).`
        : `${generated.length} candidate positions extracted (${generated.filter((item) => item.detectorPrediction).length} predicted positive, ${generated.filter((item) => !item.detectorPrediction).length} predicted negative).`)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  const exportPacket = () => {
    setMessage('')
    try {
      const unresolved = items.filter((item) => !item.fieldConsensus || !isEligibleForFieldMetrics(item.fieldConsensus))
      const reviewExport = createTacticalBlindReviewPacket(unresolved, `tempo-fork-${Date.now()}`)
      localStorage.setItem(PACKET_KEY, JSON.stringify(reviewExport))
      downloadJson(reviewExport.packet, `${reviewExport.packet.packetId}.json`)
      setMessage(fr
        ? `Dossier aveugle exporté (${reviewExport.packet.positions.length} positions). Envoie le dossier à deux réviseurs indépendants.`
        : `Blind packet exported (${reviewExport.packet.positions.length} positions). Send it to two independent reviewers.`)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error))
    }
  }

  const exportResponseTemplate = () => {
    try {
      const savedPacket = loadSavedExport().packet
      downloadJson(createTacticalBlindReviewResponseTemplate(savedPacket), `${savedPacket.packetId}-response-template.json`)
      setMessage(fr ? 'Modèle de réponse exporté. Chaque réviseur doit saisir son identifiant et justifier chaque décision.' : 'Response template exported. Each reviewer must enter their ID and rationale for every decision.')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error))
    }
  }

  const importResponse = async (file?: File) => {
    if (!file) return
    setBusy(true)
    setMessage('')
    try {
      const saved = loadSavedExport()
      const savedPacket = saved.packet
      const response = JSON.parse(await file.text())
      const imported = importTacticalBlindReviewResponse(savedPacket, response)
      const candidateIds = savedPacket.positions.map((position) => saved.candidateIdsByPositionId[position.id])
      const localIds = new Set(items.map((item) => item.id))
      if (candidateIds.some((id) => typeof id !== 'string' || !localIds.has(id))) {
        throw new Error(fr ? 'Le dossier contient des positions absentes du corpus local.' : 'The packet contains positions missing from the local corpus.')
      }

      const votesByCandidateId = new Map(
        Object.entries(saved.candidateIdsByPositionId)
          .flatMap(([positionId, candidateId]) => {
            const vote = imported.votesByPosition[positionId]
            return vote ? [[candidateId, vote] as const] : []
          }),
      )
      const updated = items.map((item) => {
        const vote = votesByCandidateId.get(item.id)
        if (!vote) return item
        const existingVotes = item.independentVotes ?? []
        if (existingVotes.some((existing) => existing.reviewerId === vote.reviewerId)) {
          throw new Error(fr
            ? `Le réviseur ${vote.reviewerId} a déjà évalué cette position.`
            : `Reviewer ${vote.reviewerId} has already reviewed this position.`)
        }
        const votes = [...existingVotes, vote]
        return { ...item, independentVotes: votes, fieldConsensus: resolveFieldReviewConsensus(votes, item.fieldAdjudication) }
      })
      if (!updated.every(isTacticalFieldCandidate)) throw new Error(fr ? 'Les réponses importées ont produit un corpus invalide.' : 'Imported responses produced an invalid corpus.')
      await saveTacticalFieldReview(updated)
      setItems(updated)
      setMessage(fr
        ? `Réponse de ${imported.reviewerId} importée. ${updated.filter((item) => item.fieldConsensus && isEligibleForFieldMetrics(item.fieldConsensus)).length} positions ont maintenant un consensus admissible.`
        : `Response from ${imported.reviewerId} imported. ${updated.filter((item) => item.fieldConsensus && isEligibleForFieldMetrics(item.fieldConsensus)).length} positions now have eligible consensus.`)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  const pct = (value: number | null) => value === null ? '—' : `${(value * 100).toFixed(1)} %`

  return (
    <main className="page" style={{ maxWidth: 900 }}>
      <h1 style={{ fontSize: 32 }}>{fr ? 'Référence tactique · Fourchettes' : 'Tactical reference · Forks'}</h1>
      <p className="muted">
        {fr
          ? 'Ce laboratoire prépare une référence annotée à l’aveugle pour contrôler le détecteur de fourchettes sur tes parties analysées locales. Les annotations et résultats restent sur cet appareil.'
          : 'This lab prepares a blind-annotated reference to check the fork detector against your locally analysed games. Annotations and results stay on this device.'}
      </p>

      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap' }}>
          <div>
            <b>{fr ? 'Données locales disponibles' : 'Available local data'}</b>
            <div className="muted">{gamesWithAnalysis} {fr ? 'parties avec évaluations coup par coup' : 'games with move-by-move evaluations'}</div>
          </div>
          <button className="btn" type="button" disabled={busy || gamesWithAnalysis === 0} onClick={generate}>
            {busy ? (fr ? 'Extraction…' : 'Extracting…') : (fr ? 'Extraire les positions' : 'Extract positions')}
          </button>
        </div>
        <p className="muted" style={{ margin: 0, fontSize: 14 }}>
          {fr
            ? 'La sélection est équilibrée entre prédictions positives et négatives (jusqu’à 60 de chaque, trois par partie). C’est utile pour trouver les erreurs, mais les taux obtenus ne représentent pas la fréquence réelle des fourchettes.'
            : 'Sampling is balanced between positive and negative predictions (up to 60 each, three per game). This helps discover errors, but resulting rates do not represent real-world fork prevalence.'}
        </p>
        <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
          <span>{fr ? 'Positions extraites' : 'Extracted positions'}: <b>{items.length}</b></span>
          <span>{fr ? 'Consensus indépendant admissible' : 'Eligible independent consensus'}: <b>{eligible}</b></span>
          <span>{fr ? 'Références restantes' : 'Unresolved references'}: <b>{items.length - eligible}</b></span>
        </div>
      </section>

      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h2 style={{ fontSize: 20 }}>{fr ? 'Revue indépendante à l’aveugle' : 'Independent blind review'}</h2>
        <p className="muted" style={{ margin: 0 }}>
          {fr
            ? 'Exporte le dossier et le modèle de réponse. Deux réviseurs examinent chaque FEN et le coup candidat, sans voir la prédiction du détecteur. Positif signifie que le coup crée une fourchette légale sur au moins deux pièces adverses, avec des cibles pertinentes et une pièce attaquante suffisamment sûre ; il ne s’agit pas d’affirmer un gain forcé. Négatif si ce critère échoue, incertain si le cas est ambigu. Justifier chaque choix. Les identifiants de réviseur sont déclaratifs, pas authentifiés.'
            : 'Export the packet and response template. Two reviewers inspect each FEN and candidate move without seeing the detector prediction. Positive means the move creates a legal fork against at least two relevant enemy targets with a sufficiently safe attacking piece; it does not claim a forced win. Negative if that criterion fails, uncertain if ambiguous. Justify each decision. Reviewer IDs are self-reported, not authenticated.'}
        </p>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button className="btn" type="button" disabled={busy || items.length === 0} onClick={exportPacket}>
            {fr ? 'Exporter le dossier aveugle' : 'Export blind packet'}
          </button>
          <button className="btn ghost" type="button" onClick={exportResponseTemplate}>
            {fr ? 'Exporter le modèle de réponse' : 'Export response template'}
          </button>
          <label className="btn ghost" style={{ cursor: busy ? 'wait' : 'pointer' }}>
            {fr ? 'Importer une réponse' : 'Import a response'}
            <input
              type="file"
              accept="application/json,.json"
              disabled={busy}
              onChange={(event) => {
                void importResponse(event.currentTarget.files?.[0])
                event.currentTarget.value = ''
              }}
              style={{ display: 'none' }}
            />
          </label>
        </div>
      </section>

      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <h2 style={{ fontSize: 20 }}>{fr ? 'Mesure sur références validées' : 'Metrics on validated references'}</h2>
        <p className="muted" style={{ margin: 0, fontSize: 14 }}>
          {fr
            ? 'Seules les annotations positives ou négatives de deux réviseurs indépendants en accord, ou un arbitrage, sont comptées. Les résultats décrivent ce lot équilibré; ils ne constituent pas une estimation représentative.'
            : 'Only positive or negative labels agreed on by two independent reviewers, or adjudicated labels, are counted. Results describe this balanced sample; they are not representative estimates.'}
        </p>
        {metrics ? (
          <>
            <div className="row" style={{ gap: 14, flexWrap: 'wrap' }}>
              <span>{fr ? 'Références' : 'References'}: <b>{metrics.eligible}</b></span>
              <span>{fr ? 'Parties sources' : 'Source games'}: <b>{metrics.games}</b></span>
              <span>{fr ? 'Précision' : 'Precision'}: <b>{pct(metrics.precision)}</b></span>
              <span>{fr ? 'Rappel' : 'Recall'}: <b>{pct(metrics.recall)}</b></span>
              <span>{fr ? 'Spécificité' : 'Specificity'}: <b>{pct(metrics.specificity)}</b></span>
              <span>F1: <b>{pct(metrics.f1)}</b></span>
            </div>
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>
              TP {metrics.truePositive} · FP {metrics.falsePositive} · FN {metrics.falseNegative} · TN {metrics.trueNegative}
              {' · '}{fr ? 'Non résolues' : 'Unresolved'} {metrics.pendingOrUnadjudicated}
              {' · '}{fr ? 'Sans prédiction' : 'No prediction'} {metrics.excludedNoPrediction}
            </p>
          </>
        ) : (
          <p className="muted" style={{ margin: 0 }}>{fr ? 'Aucune position extraite.' : 'No positions extracted.'}</p>
        )}
      </section>

      {disagreements.length > 0 && (
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h2 style={{ fontSize: 20 }}>{fr ? 'Désaccords à examiner' : 'Disagreements to inspect'}</h2>
          <p className="muted" style={{ margin: 0, fontSize: 14 }}>
            {fr
              ? 'Ces positions validées sont des faux positifs ou des faux négatifs pour le détecteur actuel. Elles servent à comprendre ses limites, pas à mesurer sa performance en population.'
              : 'These validated positions are false positives or false negatives for the current detector. They help inspect its limitations, not estimate population performance.'}
          </p>
          {disagreements.slice(0, 12).map((item) => (
            <article key={item.id} className="row" style={{ alignItems: 'center', gap: 16, borderTop: '1px solid var(--line)', paddingTop: 12 }}>
              <div style={{ width: 140, maxWidth: '40%', flex: 'none' }}>
                <Board
                  fen={item.fen}
                  compact
                  arrows={[{
                    from: item.candidateMoveUci.slice(0, 2),
                    to: item.candidateMoveUci.slice(2, 4),
                    color: item.detectorPrediction ? 'bad' : 'good',
                  }]}
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0, flex: 1 }}>
                <b>{item.detectorPrediction
                  ? (fr ? 'Faux positif' : 'False positive')
                  : (fr ? 'Faux négatif' : 'False negative')}</b>
                <span>{item.candidateMoveSan} · {fr ? 'référence' : 'reference'}: {item.fieldConsensus?.label}</span>
                <span className="muted" style={{ fontSize: 13 }}>{item.fieldConsensus?.rationale}</span>
              </div>
            </article>
          ))}
          {disagreements.length > 12 && (
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>
              {fr ? `12 premières positions affichées sur ${disagreements.length}.` : `Showing the first 12 of ${disagreements.length} positions.`}
            </p>
          )}
        </section>
      )}

      <p className="muted" style={{ fontSize: 13 }}>
        {fr
          ? 'Le coup candidat est le meilleur coup Stockfish enregistré; ce pilote mesure si le détecteur reconnaît une fourchette pertinente dans ces positions. Il ne valide pas encore les occasions manquées du joueur, la qualité du moteur, ni la performance sur toute la population. Les FEN et coups sont envoyés aux réviseurs uniquement si tu leur transmets les fichiers.'
          : 'The candidate move is the stored Stockfish best move; this pilot checks whether the detector recognizes a meaningful fork in these positions. It does not yet validate missed opportunities by the player, engine quality, or population-wide performance. FENs and moves are shared with reviewers only if you send them the files.'}
      </p>
      {message && <p role="status">{message}</p>}
      <Link className="crumb" to="/fiabilite">{fr ? 'Retour au laboratoire des détecteurs' : 'Back to detector reliability'}</Link>
    </main>
  )
}
