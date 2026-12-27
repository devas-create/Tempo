import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useSettings } from '../SettingsProvider'
import type { MsgKey } from '../i18n'
import { getTablebase } from '../analysis/tablebase'
import { Board } from '../components/Board'
import { buildEndgameFieldCandidates, isValidFieldRationale, mergeFieldReviewCandidates, toExportableFieldRecords, type EndgameFieldCandidate, type FieldReviewLabel } from '../analysis/endgameFieldReview'
import { createBlindReviewPacket, importBlindReviewResponse } from '../analysis/endgameBlindReviewExchange'
import { isEligibleForFieldMetrics, resolveFieldReviewConsensus, type FieldAdjudication } from '../analysis/endgameReviewConsensus'
import { calculateEndgameFieldMetrics } from '../analysis/endgameFieldMetrics'
import { calculateEndgameFieldErrorAudit } from '../analysis/endgameFieldErrorAudit'
import { calculateEndgameErrorFeatureBreakdown, type EndgameErrorFeature } from '../analysis/endgameErrorFeatureBreakdown'
import { loadGames } from '../data/games'
import { loadEndgameFieldReview, saveEndgameFieldReview } from '../data/endgameFieldReview'

const THEME_LABELS: Record<EndgameFieldCandidate['theme'], { fr: string; en: string }> = {
  'pawn-endgame': { fr: 'Finale de pions', en: 'Pawn endgame' },
  'rook-endgame': { fr: 'Finale de tours', en: 'Rook endgame' },
  'bishop-endgame': { fr: 'Finale de fous', en: 'Bishop endgame' },
  'knight-endgame': { fr: 'Finale de cavaliers', en: 'Knight endgame' },
  'queen-endgame': { fr: 'Finale de dames', en: 'Queen endgame' },
  'minor-endgame': { fr: 'Finale de pièces mineures', en: 'Minor-piece endgame' },
  opposition: { fr: 'Opposition directe', en: 'Direct opposition' },
}

export function EndgameFieldReview() {
  const { s, t } = useSettings()
  const fr = s.lang === 'fr'
  const [items, setItems] = useState<EndgameFieldCandidate[]>(() => loadEndgameFieldReview())
  const [activeId, setActiveId] = useState('')
  const [skippedIds, setSkippedIds] = useState<string[]>([])
  const [themeFilter, setThemeFilter] = useState<'all' | EndgameFieldCandidate['theme']>('all')
  const [rationale, setRationale] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [arbitrationId, setArbitrationId] = useState('')
  const [arbiterId, setArbiterId] = useState('')
  const [arbitrationLabel, setArbitrationLabel] = useState<'positive' | 'negative'>('positive')
  const [arbitrationRationale, setArbitrationRationale] = useState('')

  const pending = useMemo(
    () => items.filter((item) => item.reviewStatus === 'pending'
      && !skippedIds.includes(item.id)
      && (themeFilter === 'all' || item.theme === themeFilter)),
    [items, skippedIds, themeFilter],
  )
  const active = pending.find((item) => item.id === activeId) ?? pending[0]
  const arbitrationItems = items.filter((item) => (item.independentVotes?.length ?? 0) >= 2 && item.fieldConsensus?.reviewStatus === 'reviewed')
  const arbitrationActive = arbitrationItems.find((item) => item.id === arbitrationId) ?? arbitrationItems[0]
  const sourceGame = active ? loadGames().find((game) => game.id === active.sourceGameId) : undefined
  const reviewed = items.filter((item) => item.reviewStatus === 'reviewed').length
  const gamesWithAnalysis = loadGames().filter((game) => Array.isArray(game.allMoves) && game.allMoves.length > 0).length
  const fieldMetrics = calculateEndgameFieldMetrics(items)
  const fieldErrorAudit = calculateEndgameFieldErrorAudit(items)
  const errorFeatureBreakdown = calculateEndgameErrorFeatureBreakdown(items)
  const formatRate = (value: number | null) => value === null ? '—' : `${(value * 100).toFixed(1)} %`

  // Consultation tablebase optionnelle : uniquement si le réglage est activé,
  // avec cache local (les résultats restent disponibles hors ligne).
  useEffect(() => {
    if (!active || !s.tablebaseOnline || active.tablebase) return
    let cancelled = false
    void getTablebase(active.fen, true).then((result) => {
      if (cancelled || !result) return
      setItems((current) => {
        const updated = current.map((item) => item.id === active.id ? { ...item, tablebase: result } : item)
        void saveEndgameFieldReview(updated)
        return updated
      })
    })
    return () => { cancelled = true }
  }, [active, s.tablebaseOnline])

  const generate = async () => {
    setBusy(true)
    setMessage('')
    try {
      const generated = await buildEndgameFieldCandidates(loadGames(), 40)
      const merged = mergeFieldReviewCandidates(generated, items)
      await saveEndgameFieldReview(merged)
      setItems(merged)
      setActiveId('')
      setSkippedIds([])
      setRationale('')
      setMessage(fr ? `${generated.length} positions candidates prêtes à examiner.` : `${generated.length} candidate positions ready to review.`)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  const annotate = async (label: FieldReviewLabel) => {
    if (!active || !isValidFieldRationale(rationale)) return
    const updated = items.map((item) => item.id === active.id
      ? { ...item, label, rationale: rationale.trim(), reviewStatus: 'reviewed' as const, reviewerCount: 1 }
      : item)
    setBusy(true)
    try {
      await saveEndgameFieldReview(updated)
      setItems(updated)
      setActiveId('')
      setRationale('')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  const exportBlindPacket = () => {
    try {
      const candidates = items.filter((item) => item.reviewStatus === 'pending' || item.reviewStatus === 'reviewed')
      const packetId = `tempo-${Date.now()}`
      const packet = createBlindReviewPacket(candidates, packetId)
      localStorage.setItem('tempo.endgame-blind-review-packet', JSON.stringify(packet))
      const blob = new Blob([JSON.stringify(packet, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `tempo-blind-endgame-review-${packetId}.json`
      anchor.click()
      URL.revokeObjectURL(url)
      setMessage(fr ? `Dossier aveugle exporté : ${packet.positions.length} positions. Conserve ce dossier pour importer les réponses.` : `Blind packet exported: ${packet.positions.length} positions. Keep this packet to import responses.`)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error))
    }
  }

  const importBlindResponse = async (file?: File) => {
    if (!file) return
    setBusy(true)
    setMessage('')
    try {
      const packetText = localStorage.getItem('tempo.endgame-blind-review-packet')
      if (!packetText) throw new Error(fr ? 'Aucun dossier aveugle local. Exporte d’abord le dossier sur cet appareil.' : 'No local blind packet. Export the packet on this device first.')
      const packet = JSON.parse(packetText)
      const response = JSON.parse(await file.text())
      const imported = importBlindReviewResponse(packet, response)
      const updated = items.map((item) => {
        const vote = imported.votesByPosition[item.id]
        if (!vote) return item
        const existingVotes = item.independentVotes ?? []
        if (existingVotes.some((existing) => existing.reviewerId === vote.reviewerId)) {
          throw new Error(fr ? `Le réviseur ${vote.reviewerId} a déjà voté pour cette position.` : `Reviewer ${vote.reviewerId} has already voted on this position.`)
        }
        const votes = [...existingVotes, vote]
        const consensus = resolveFieldReviewConsensus(votes, item.fieldAdjudication)
        return { ...item, independentVotes: votes, fieldConsensus: consensus }
      })
      await saveEndgameFieldReview(updated)
      setItems(updated)
      const eligible = updated.filter((item) => item.fieldConsensus && isEligibleForFieldMetrics(item.fieldConsensus)).length
      setMessage(fr ? `Réponse de ${imported.reviewerId} importée. ${eligible} positions disposent maintenant d’un consensus admissible.` : `Response from ${imported.reviewerId} imported. ${eligible} positions now have eligible consensus.`)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  const submitAdjudication = async () => {
    if (!arbitrationActive || !arbiterId.trim() || !isValidFieldRationale(arbitrationRationale)) return
    const adjudication: FieldAdjudication = {
      reviewerId: arbiterId.trim(),
      label: arbitrationLabel,
      rationale: arbitrationRationale.trim(),
    }
    setBusy(true)
    setMessage('')
    try {
      const updated = items.map((item) => item.id === arbitrationActive.id
        ? { ...item, fieldAdjudication: adjudication, fieldConsensus: resolveFieldReviewConsensus(item.independentVotes ?? [], adjudication) }
        : item)
      await saveEndgameFieldReview(updated)
      setItems(updated)
      setArbitrationId('')
      setArbiterId('')
      setArbitrationRationale('')
      setMessage(fr ? 'Arbitrage enregistré. La position est admissible aux métriques si le consensus est valide.' : 'Adjudication saved. The position is eligible for metrics if consensus is valid.')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  const exportReviewed = () => {
    const records = toExportableFieldRecords(items)
    const blob = new Blob([JSON.stringify({ version: 1, records }, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'tempo-endgame-field-review.json'
    anchor.click()
    URL.revokeObjectURL(url)
  }

  return (
    <main className="page" style={{ maxWidth: 900 }}>
      <h1 style={{ fontSize: 32 }}>{fr ? 'Laboratoire des finales réelles' : 'Real-game endgame lab'}</h1>
      <p className="muted">
        {fr
          ? 'Les positions proviennent uniquement des parties Chess.com déjà analysées et conservées sur cet appareil. Rien n’est envoyé automatiquement.'
          : 'Positions come only from Chess.com games already analysed and stored on this device. Nothing is uploaded automatically.'}
      </p>

      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <div>
            <b>{fr ? 'Parties analysées disponibles' : 'Analysed games available'}</b>
            <div className="muted">{gamesWithAnalysis} · {fr ? 'avec positions détaillées' : 'with move-by-move positions'}</div>
          </div>
          <button className="btn" type="button" disabled={busy || gamesWithAnalysis === 0} onClick={generate}>
            {busy ? (fr ? 'Préparation…' : 'Preparing…') : (fr ? 'Extraire les positions' : 'Extract positions')}
          </button>
        </div>
        <div className="row" style={{ gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
          <span>{fr ? 'À examiner' : 'To review'} : <b>{pending.length}</b></span>
          <span>{fr ? 'Examinées' : 'Reviewed'} : <b>{reviewed} / {items.length}</b></span>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, marginLeft: 'auto' }}>
            <span style={{ fontSize: 14 }}>{fr ? 'Filtrer par theme' : 'Filter by theme'}</span>
            <select
              value={themeFilter}
              onChange={(event) => { setThemeFilter(event.target.value as 'all' | EndgameFieldCandidate['theme']); setActiveId('') }}
              aria-label={fr ? 'Filtrer par theme' : 'Filter by theme'}
            >
              <option value="all">{fr ? 'Tous les themes' : 'All themes'}</option>
              {Object.entries(THEME_LABELS).map(([theme, labels]) => (
                <option key={theme} value={theme}>{labels[s.lang]}</option>
              ))}
            </select>
          </label>
        </div>
      </section>

      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div>
          <b>{fr ? 'Mesures de fiabilité sur références validées' : 'Reliability metrics on validated references'}</b>
          <p className="muted" style={{ margin: '4px 0 0' }}>{fr ? 'Seules les positions avec deux réviseurs indépendants en accord, ou un arbitrage valide, entrent dans ces calculs. Les avis incertains, seuls ou sans prédiction sont exclus.' : 'Only positions with two agreeing independent reviewers, or valid adjudication, enter these calculations. Uncertain, single-reviewer or prediction-less records are excluded.'}</p>
        </div>
        {fieldMetrics.length === 0 ? (
          <p className="muted">{fr ? 'Aucune position de finale disponible.' : 'No endgame positions available.'}</p>
        ) : fieldMetrics.map((metric) => (
          <div key={metric.theme} style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
            <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
              <b>{THEME_LABELS[metric.theme][s.lang]}</b>
              <span className="muted">{fr ? 'Références admissibles' : 'Eligible references'} : {metric.eligible}</span>
            </div>
            <div className="row" style={{ gap: 12, flexWrap: 'wrap', marginTop: 6 }}>
              <span>{fr ? 'Précision' : 'Precision'} : <b>{formatRate(metric.precision)}</b></span>
              <span>{fr ? 'Rappel' : 'Recall'} : <b>{formatRate(metric.recall)}</b></span>
              <span>{fr ? 'Spécificité' : 'Specificity'} : <b>{formatRate(metric.specificity)}</b></span>
              <span>F1 : <b>{formatRate(metric.f1)}</b></span>
            </div>
            <div className="muted" style={{ fontSize: 13, marginTop: 5 }}>
              TP {metric.truePositive} · FP {metric.falsePositive} · FN {metric.falseNegative} · TN {metric.trueNegative}
              {' · '}{fr ? 'Sans prédiction' : 'No prediction'} {metric.excludedNoPrediction}
              {' · '}{fr ? 'Non validées' : 'Not validated'} {metric.pendingOrUnadjudicated}
            </div>
          </div>
        ))}
        <p className="muted" style={{ fontSize: 12, margin: 0 }}>{fr ? 'Ces résultats décrivent uniquement le corpus local actuellement validé. Ils ne sont pas représentatifs de toutes les parties Chess.com tant que l’échantillon n’est pas assez large et diversifié.' : 'These results describe only the currently validated local corpus. They are not representative of all Chess.com games until the sample is sufficiently large and diverse.'}</p>
      </section>

      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div>
          <b>{fr ? 'Analyse des erreurs des détecteurs' : 'Detector error analysis'}</b>
          <p className="muted" style={{ margin: '4px 0 0' }}>{fr ? 'Les faux positifs et faux négatifs validés sont ventilés par thème, composition matérielle et camp au trait. Ouvre un groupe pour revoir les positions concrètes.' : 'Validated false positives and false negatives are grouped by theme, material profile and side to move. Open a group to inspect concrete positions.'}</p>
        </div>
        {fieldErrorAudit.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>{fr ? 'Aucune erreur validée à analyser pour le moment. Il faut des références indépendantes admissibles.' : 'No validated errors to analyse yet. Eligible independent references are required.'}</p>
        ) : fieldErrorAudit.map((group) => {
          const profileLabels = {
            'bare-kings': fr ? 'Rois seuls' : 'Bare kings',
            'pawn-only': fr ? 'Pions uniquement' : 'Pawns only',
            'rook-only': fr ? 'Tours sans pièces mineures' : 'Rooks, no minor pieces',
            'bishop-only': fr ? 'Fous sans autres pièces' : 'Bishops only',
            'knight-only': fr ? 'Cavaliers sans autres pièces' : 'Knights only',
            'queen-present': fr ? 'Dame présente' : 'Queen present',
            'rook-and-minor': fr ? 'Tour et pièce mineure' : 'Rook and minor piece',
            'bishop-and-knight': fr ? 'Fous et cavaliers' : 'Bishops and knights',
            'other-mixed': fr ? 'Matériel mixte' : 'Mixed material',
          }
          return (
            <details key={group.theme + group.errorKind + group.positionProfile + group.sideToMove} style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
              <summary style={{ cursor: 'pointer' }}>
                <b>{THEME_LABELS[group.theme][s.lang]}</b> · {group.errorKind === 'false-positive' ? (fr ? 'Faux positifs' : 'False positives') : (fr ? 'Faux négatifs' : 'False negatives')} · {profileLabels[group.positionProfile]} · {group.sideToMove === 'white' ? (fr ? 'Blancs au trait' : 'White to move') : (fr ? 'Noirs au trait' : 'Black to move')} · <b>{group.count}</b>
              </summary>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '10px 0 0 16px' }}>
                {group.examples.map((example) => (
                  <div key={example.id} style={{ borderLeft: '2px solid var(--border)', paddingLeft: 10 }}>
                    <div className="muted" style={{ fontSize: 12 }}>{example.id}</div>
                    <div style={{ width: 'min(100%, 220px)', margin: '8px 0' }}>
                      <Board fen={example.fen} flip={example.fen.split(' ')[1] === 'b'} compact />
                    </div>
                    <div className="muted" style={{ fontSize: 12 }}>{fr ? 'Position orientée du côté au trait' : 'Board oriented from the side-to-move perspective'}</div>
                    {example.playedSan && <div>{fr ? 'Joué' : 'Played'}: <b>{example.playedSan}</b>{example.bestSan ? ` · ${fr ? 'Meilleur' : 'Best'}: ${example.bestSan}` : ''}</div>}
                    {typeof example.lossCp === 'number' && <div className="muted">{fr ? 'Perte estimée' : 'Estimated loss'}: {example.lossCp} cp</div>}
                    <div className="card" style={{ padding: 10, margin: '8px 0', background: 'var(--raised)' }}>
                      <b>{fr ? 'Faits observables dans la position' : 'Observable position facts'}</b>
                      <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                        {fr ? 'Matériel Blanc' : 'White material'}: P {example.evidence.material.white.p} · C {example.evidence.material.white.n} · F {example.evidence.material.white.b} · T {example.evidence.material.white.r} · D {example.evidence.material.white.q}
                        {' · '}{fr ? 'Noir' : 'Black'}: P {example.evidence.material.black.p} · C {example.evidence.material.black.n} · F {example.evidence.material.black.b} · T {example.evidence.material.black.r} · D {example.evidence.material.black.q}
                      </div>
                      <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                        {fr ? 'Roi blanc' : 'White king'} {example.evidence.kings.white.square} · {fr ? 'distance au centre' : 'center distance'} {example.evidence.kings.white.centerDistance} · {fr ? 'coups légaux' : 'legal moves'} {example.evidence.kings.white.legalMoves ?? '—'}
                      </div>
                      <div className="muted" style={{ fontSize: 12 }}>
                        {fr ? 'Roi noir' : 'Black king'} {example.evidence.kings.black.square} · {fr ? 'distance au centre' : 'center distance'} {example.evidence.kings.black.centerDistance} · {fr ? 'coups légaux' : 'legal moves'} {example.evidence.kings.black.legalMoves ?? '—'}
                      </div>
                      <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                        {example.evidence.directOpposition
                          ? (fr ? `Opposition directe : ${example.evidence.directOpposition.holder === 'white' ? 'Blancs' : 'Noirs'} la détiennent (axe ${example.evidence.directOpposition.axis === 'file' ? 'colonne' : 'rangée'}).` : `Direct opposition: ${example.evidence.directOpposition.holder} holds it (${example.evidence.directOpposition.axis} axis).`)
                          : (fr ? 'Pas d’opposition directe détectée (cela ne couvre pas les oppositions distantes ou diagonales).' : 'No direct opposition detected (distant or diagonal opposition is not covered).')}
                      </div>
                      {example.evidence.bishopProfile && (
                        <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                          {fr ? 'Fous blancs' : 'White bishops'}: {example.evidence.bishopProfile.white.count} ({example.evidence.bishopProfile.white.lightSquares} {fr ? 'cases claires' : 'light squares'}, {example.evidence.bishopProfile.white.darkSquares} {fr ? 'cases sombres' : 'dark squares'})
                          {' · '}{fr ? 'Fous noirs' : 'Black bishops'}: {example.evidence.bishopProfile.black.count} ({example.evidence.bishopProfile.black.lightSquares} {fr ? 'cases claires' : 'light squares'}, {example.evidence.bishopProfile.black.darkSquares} {fr ? 'cases sombres' : 'dark squares'})
                          {' · '}{fr ? 'Paire de fous' : 'Bishop pair'}: {example.evidence.bishopProfile.white.hasBishopPair ? (fr ? 'blancs' : 'white') : ''}{example.evidence.bishopProfile.white.hasBishopPair && example.evidence.bishopProfile.black.hasBishopPair ? ' / ' : ''}{example.evidence.bishopProfile.black.hasBishopPair ? (fr ? 'noirs' : 'black') : ''}{!example.evidence.bishopProfile.white.hasBishopPair && !example.evidence.bishopProfile.black.hasBishopPair ? (fr ? 'aucune' : 'neither') : ''}
                          {' · '}{fr ? 'Fous uniques' : 'Single bishops'}: {example.evidence.bishopProfile.singleBishopsOnOppositeColors === true ? (fr ? 'couleurs opposées' : 'opposite colors') : example.evidence.bishopProfile.singleBishopsOnSameColor === true ? (fr ? 'même couleur' : 'same color') : (fr ? 'non applicable' : 'not applicable')}
                        </div>
                      )}
                    </div>
                    <div className="muted" style={{ fontSize: 12, overflowWrap: 'anywhere' }}>FEN: {example.fen}</div>
                  </div>
                ))}
              </div>
            </details>
          )
        })}
        <p className="muted" style={{ fontSize: 12, margin: 0 }}>{fr ? 'Cette ventilation aide à cibler les cas à inspecter ; elle ne démontre pas la cause de l’erreur. Les groupes reposent uniquement sur les annotations validées locales et peuvent être petits ou biaisés.' : 'This breakdown helps target cases for inspection; it does not establish why an error occurred. Groups use only locally validated annotations and may be small or biased.'}</p>
      </section>

      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div>
          <b>{fr ? 'Signatures descriptives des erreurs' : 'Descriptive error signatures'}</b>
          <p className="muted" style={{ margin: '4px 0 0' }}>{fr ? 'Ventilation selon la centralisation et la mobilité des rois, l’opposition directe et, dans les finales de fous, les couleurs des cases et la paire de fous. Ces caractéristiques servent à formuler des hypothèses, pas à prouver une cause.' : 'Slices by king centralization and mobility, direct opposition and, in bishop endings, square colors and bishop pairs. These features help formulate hypotheses; they do not prove a cause.'}</p>
        </div>
        {errorFeatureBreakdown.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>{fr ? 'Aucune erreur validée ne permet encore cette analyse.' : 'No validated errors are available for this analysis yet.'}</p>
        ) : errorFeatureBreakdown.map((group) => {
          const featureLabels: Record<EndgameErrorFeature, string> = {
            'king-centralization': fr ? 'Centralisation relative des rois' : 'Relative king centralization',
            'side-to-move-king-mobility': fr ? 'Coups légaux du roi au trait' : 'Legal moves for side-to-move king',
            'direct-opposition': fr ? 'Opposition directe' : 'Direct opposition',
            'bishop-pair': fr ? 'Paire de fous' : 'Bishop pair',
            'single-bishop-color-relation': fr ? 'Couleur des fous (un chacun)' : 'Bishop color relation (one each)',
          }
          const valueLabels = {
            'white-closer': fr ? 'Roi blanc plus proche du centre' : 'White king closer to center',
            'black-closer': fr ? 'Roi noir plus proche du centre' : 'Black king closer to center',
            equal: fr ? 'Distance égale au centre' : 'Equal center distance',
            '0-2': '0–2',
            '3-5': '3–5',
            '6+': '6+',
            unavailable: fr ? 'Indisponible' : 'Unavailable',
            present: fr ? 'Détectée' : 'Detected',
            'not-detected': fr ? 'Non détectée' : 'Not detected',
            both: fr ? 'Les deux camps' : 'Both sides',
            white: fr ? 'Blancs' : 'White',
            black: fr ? 'Noirs' : 'Black',
            neither: fr ? 'Aucun camp' : 'Neither side',
            opposite: fr ? 'Couleurs opposées' : 'Opposite colors',
            same: fr ? 'Même couleur' : 'Same color',
            'not-one-each': fr ? 'Pas exactement un fou chacun' : 'Not exactly one bishop each',
          }
          return (
            <details key={group.theme + group.errorKind + group.feature + group.value} style={{ borderTop: '1px solid var(--border)', paddingTop: 8 }}>
              <summary style={{ cursor: 'pointer' }}>
                <b>{THEME_LABELS[group.theme][s.lang]}</b> · {group.errorKind === 'false-positive' ? (fr ? 'Faux positifs' : 'False positives') : (fr ? 'Faux négatifs' : 'False negatives')} · {featureLabels[group.feature]} : {valueLabels[group.value as keyof typeof valueLabels] ?? group.value} · <b>{group.count}</b>
              </summary>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '10px 0 0 16px' }}>
                {group.examples.map((example) => (
                  <div key={example.id} style={{ borderLeft: '2px solid var(--border)', paddingLeft: 10 }}>
                    <div className="muted" style={{ fontSize: 12 }}>{example.id}</div>
                    <div style={{ width: 'min(100%, 220px)', margin: '8px 0' }}>
                      <Board fen={example.fen} flip={example.fen.split(' ')[1] === 'b'} compact />
                    </div>
                    <div className="muted" style={{ fontSize: 12 }}>
                      {fr ? 'Rois' : 'Kings'} : {example.evidence.kings.white.square} ({example.evidence.kings.white.centerDistance}) · {example.evidence.kings.black.square} ({example.evidence.kings.black.centerDistance})
                      {' · '}{fr ? 'Coups légaux du roi au trait' : 'Side-to-move king legal moves'} : {example.evidence.kings[example.evidence.sideToMove].legalMoves ?? '—'}
                      {' · '}{fr ? 'Opposition directe' : 'Direct opposition'} : {example.evidence.directOpposition ? (fr ? 'oui' : 'yes') : (fr ? 'non détectée' : 'not detected')}
                    </div>
                    <div className="muted" style={{ fontSize: 12, overflowWrap: 'anywhere' }}>FEN: {example.fen}</div>
                  </div>
                ))}
              </div>
            </details>
          )
        })}
        <p className="muted" style={{ fontSize: 12, margin: 0 }}>{fr ? 'Les dimensions sont calculées séparément pour éviter de créer des groupes croisés trop petits. Un même fait peut être associé à plusieurs erreurs sans en être la cause.' : 'Dimensions are calculated independently to avoid overly small cross-groups. A feature may be associated with errors without causing them.'}</p>
      </section>

      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <b>{fr ? 'Revue indépendante à l’aveugle' : 'Blind independent review'}</b>
        <p className="muted" style={{ margin: 0 }}>{fr ? 'Exporte un dossier sans prédictions ni annotations antérieures, puis importe les réponses des réviseurs. Les votes sont conservés localement.' : 'Export a packet without predictions or prior annotations, then import reviewers’ responses. Votes are stored locally.'}</p>
        <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
          <button className="btn" type="button" disabled={busy || items.length === 0} onClick={exportBlindPacket}>{fr ? 'Exporter un dossier aveugle' : 'Export blind packet'}</button>
          <label className="btn ghost" style={{ cursor: busy ? 'wait' : 'pointer' }}>
            {fr ? 'Importer une réponse JSON' : 'Import JSON response'}
            <input type="file" accept="application/json,.json" disabled={busy} style={{ display: 'none' }} onChange={(event) => { void importBlindResponse(event.target.files?.[0]); event.currentTarget.value = '' }} />
          </label>
        </div>
        <div className="muted" style={{ fontSize: 13 }}>
          {fr ? 'Consensus indépendant admissible' : 'Eligible independent consensus'} : <b>{items.filter((item) => item.fieldConsensus && isEligibleForFieldMetrics(item.fieldConsensus)).length}</b>
        </div>
      </section>

      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div>
          <b>{fr ? 'Arbitrage des désaccords' : 'Disagreement adjudication'}</b>
          <p className="muted" style={{ margin: '4px 0 0' }}>{fr ? 'Les positions où les réviseurs indépendants divergent restent hors des métriques. Un arbitre distinct peut examiner les avis et trancher.' : 'Positions with conflicting independent reviews stay out of metrics. A separate adjudicator can inspect the votes and decide.'}</p>
        </div>
        {arbitrationItems.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>{fr ? 'Aucun désaccord à arbitrer pour le moment.' : 'No disagreements to adjudicate right now.'}</p>
        ) : (
          <>
            <label htmlFor="endgame-arbitration-position">{fr ? 'Position à arbitrer' : 'Position to adjudicate'}</label>
            <select id="endgame-arbitration-position" value={arbitrationActive?.id ?? ''} onChange={(event) => { setArbitrationId(event.target.value); setArbiterId(''); setArbitrationRationale('') }}>
              {arbitrationItems.map((item) => <option key={item.id} value={item.id}>{THEME_LABELS[item.theme][s.lang]} · {fr ? 'demi-coup' : 'ply'} {item.ply} · {item.independentVotes?.length ?? 0} {fr ? 'avis' : 'votes'}</option>)}
            </select>
            {arbitrationActive && (
              <>
                <div style={{ maxWidth: 360 }}><Board fen={arbitrationActive.fen} flip={arbitrationActive.side === 'black'} /></div>
                <div className="card" style={{ padding: 12, background: 'var(--raised)' }}>
                  <b>{fr ? 'Avis indépendants' : 'Independent votes'}</b>
                  {arbitrationActive.independentVotes?.map((vote) => (
                    <div key={vote.reviewerId} style={{ borderTop: '1px solid var(--border)', paddingTop: 8, marginTop: 8 }}>
                      <b>{vote.reviewerId} · {vote.label === 'positive' ? (fr ? 'Présent' : 'Present') : vote.label === 'negative' ? (fr ? 'Absent' : 'Absent') : (fr ? 'Incertain' : 'Uncertain')}</b>
                      <p style={{ margin: '4px 0 0' }}>{vote.rationale}</p>
                    </div>
                  ))}
                </div>
                <label htmlFor="endgame-arbiter-id">{fr ? 'Identifiant de l’arbitre (distinct des réviseurs)' : 'Adjudicator ID (must differ from reviewers)'}</label>
                <input id="endgame-arbiter-id" value={arbiterId} onChange={(event) => setArbiterId(event.target.value)} placeholder="arbiter-01" />
                <label htmlFor="endgame-arbitration-label">{fr ? 'Décision finale' : 'Final decision'}</label>
                <select id="endgame-arbitration-label" value={arbitrationLabel} onChange={(event) => setArbitrationLabel(event.target.value as 'positive' | 'negative')}>
                  <option value="positive">{fr ? 'Motif présent' : 'Motif present'}</option>
                  <option value="negative">{fr ? 'Motif absent' : 'Motif absent'}</option>
                </select>
                <label htmlFor="endgame-arbitration-rationale">{fr ? 'Justification de l’arbitrage (20 caractères minimum)' : 'Adjudication rationale (at least 20 characters)'}</label>
                <textarea id="endgame-arbitration-rationale" rows={4} value={arbitrationRationale} onChange={(event) => setArbitrationRationale(event.target.value)} placeholder={fr ? 'Explique les éléments de la position qui justifient la décision…' : 'Explain the position features supporting the decision…'} />
                <button className="btn" type="button" disabled={busy || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{1,39}$/.test(arbiterId.trim()) || !isValidFieldRationale(arbitrationRationale)} onClick={() => void submitAdjudication()}>{fr ? 'Enregistrer l’arbitrage' : 'Save adjudication'}</button>
              </>
            )}
          </>
        )}
      </section>

      {active ? (
        <section className="card" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: 20, alignItems: 'start' }}>
          <div>
            <Board fen={active.fen} flip={active.side === 'black'} />
            <p className="muted" style={{ fontSize: 13, overflowWrap: 'anywhere' }}>FEN : {active.fen}</p>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <span className="muted">{fr ? 'Thème à vérifier' : 'Theme to review'}</span>
              <h2 style={{ margin: '4px 0' }}>{THEME_LABELS[active.theme][s.lang]}</h2>
              <span className="muted">{fr ? 'Demi-coup' : 'Ply'} {active.ply} · {active.side === 'white' ? (fr ? 'Blancs au trait' : 'White to move') : (fr ? 'Noirs au trait' : 'Black to move')}</span>
              {active.playedSan && <p style={{ margin: '6px 0 0' }}>{fr ? 'Coup joué' : 'Played move'} : <b>{active.playedSan}</b>{active.bestSan ? ` · ${fr ? 'Meilleur coup moteur' : 'Engine best'} : ${active.bestSan}` : ''}</p>}
              {typeof active.lossCp === 'number' && <p className="muted" style={{ margin: 0 }}>{fr ? 'Perte estimée' : 'Estimated loss'} : {active.lossCp} cp{typeof active.depth === 'number' ? ` · ${fr ? 'profondeur' : 'depth'} ${active.depth}` : ''}</p>}
              {active.tablebase && (
                <p className="muted" style={{ margin: '6px 0 0' }}>
                  {t('endgameField.tablebase')} : <b>{t((`endgameField.tablebase${active.tablebase.whiteCategory === 'win' ? 'Win' : active.tablebase.whiteCategory === 'draw' ? 'Draw' : 'Loss'}`) as MsgKey)}</b>
                  {typeof active.tablebase.whiteDtz === 'number' ? ` · DTZ ${active.tablebase.whiteDtz}` : ''}
                </p>
              )}
              <p className="muted" style={{ margin: '6px 0 0' }}>{fr ? 'Partie contre' : 'Game against'} {active.opponent} · {active.gameDate}</p>
              {sourceGame?.url && <a href={sourceGame.url} target="_blank" rel="noreferrer">{fr ? 'Ouvrir la partie Chess.com' : 'Open Chess.com game'}</a>}
            </div>
            <div className="card" style={{ padding: 12, background: 'var(--raised)' }}>
              <b>{fr ? 'Prédiction actuelle de Tempo' : 'Current Tempo prediction'}</b>
              <p style={{ margin: '6px 0 0' }}>{active.detectorPrediction === null
                ? (fr ? 'Pas de prédiction automatique' : 'No automatic prediction')
                : active.detectorPrediction ? (fr ? 'Motif détecté' : 'Motif detected') : (fr ? 'Motif non détecté' : 'Motif not detected')}</p>
            </div>
            <label htmlFor="field-rationale">{fr ? 'Pourquoi ce diagnostic est-il correct ou incorrect ?' : 'Why is this diagnosis correct or incorrect?'}</label>
            <textarea id="field-rationale" rows={4} value={rationale} onChange={(event) => setRationale(event.target.value)} placeholder={fr ? 'Décris les éléments concrets de la position…' : 'Describe concrete features of the position…'} />
            <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
              <button className="btn" type="button" disabled={busy || !isValidFieldRationale(rationale)} onClick={() => annotate('positive')}>{fr ? 'Présent' : 'Present'}</button>
              <button className="btn ghost" type="button" disabled={busy || !isValidFieldRationale(rationale)} onClick={() => annotate('negative')}>{fr ? 'Absent' : 'Absent'}</button>
              <button className="btn ghost" type="button" disabled={busy || !isValidFieldRationale(rationale)} onClick={() => annotate('uncertain')}>{fr ? 'Incertain' : 'Uncertain'}</button>
            </div>
            <button className="btn ghost" type="button" disabled={busy} onClick={() => { setSkippedIds((current) => [...current, active.id]); setActiveId(''); setRationale('') }}>{fr ? 'Passer cette position' : 'Skip this position'}</button>
          </div>
        </section>
      ) : (
        <section className="card">
          <p>{fr ? 'Aucune position en attente. Extrais les positions de tes parties analysées pour commencer.' : 'No pending positions. Extract positions from your analysed games to begin.'}</p>
        </section>
      )}

      {reviewed > 0 && (
        <section className="card">
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap' }}>
            <div>
              <b>{fr ? 'Annotations enregistrées localement' : 'Annotations saved locally'}</b>
              <p className="muted" style={{ margin: '4px 0 0' }}>{fr ? 'Elles ont un seul réviseur et ne comptent pas encore dans les métriques de référence.' : 'They have one reviewer and are not yet eligible for reference metrics.'}</p>
            </div>
            <button className="btn ghost" type="button" onClick={exportReviewed}>{fr ? 'Exporter les annotations' : 'Export annotations'}</button>
          </div>
        </section>
      )}

      <p className="muted" style={{ fontSize: 13 }}>
        {fr
          ? 'Les annotations restent privées sur cet appareil. Une position examinée par une seule personne n’est pas considérée comme une vérité de référence : il faudra une seconde revue indépendante avant de calculer la précision réelle.'
          : 'Annotations remain private on this device. A position reviewed by one person is not ground truth: an independent second review is required before calculating real accuracy.'}
      </p>
      <Link to="/fiabilite" className="btn ghost">{fr ? 'Retour au laboratoire des détecteurs' : 'Back to detector reliability'}</Link>
      {message && <p role="status" className="muted">{message}</p>}
    </main>
  )
}
