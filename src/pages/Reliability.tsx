import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useSettings } from '../SettingsProvider'
import { detectedInPuzzle, evaluatePrecision, EVAL_THEMES, RELIABILITY_SAMPLE_SIZES, type PrecisionRow } from '../analysis/detectorEval'
import { fetchNextPuzzle, PuzzleError } from '../data/lichessPuzzles'
import { buildEngineCorpus, replayEngineCorpus, summarizeEngineCorpus, type CorpusLabSummary, type EngineCorpusManifest } from '../analysis/corpusLab'
import { corpusRunDelta, loadEngineCorpusRuns, previousEngineCorpusRun, recordEngineCorpusRun, type EngineCorpusRun } from '../data/engineCorpusHistory'
import { loadGames } from '../data/games'

/** Pause entre deux demandes, pour rester raisonnable avec Lichess. */
const PAUSE_MS = 800

type Row = { tested: number; detected: number }

type ReliabilitySample = {
  puzzleId: string
  angle: string
  themeId: string
  rating: number
  fen: string
  solution: string[]
  lichessThemes: string[]
  detected: boolean
}

type ReliabilityManifest = {
  schemaVersion: 1
  createdAt: string
  source: 'lichess-api-puzzle-next'
  difficulty: 'normal'
  samples: ReliabilitySample[]
}

/** Compte le rappel d'un corpus déjà enregistré, sans aucun appel à Lichess. */
function evaluateCorpus(samples: ReliabilitySample[]): { rows: Record<string, Row>; evaluated: ReliabilitySample[] } {
  const rows: Record<string, Row> = {}
  const evaluated: ReliabilitySample[] = []
  for (const sample of samples) {
    if (!sample.fen || !Array.isArray(sample.solution) || !sample.themeId) continue
    const themes = detectedInPuzzle(sample.fen, sample.solution) as Set<string>
    const isDetected = themes.has(sample.themeId)
    const row = rows[sample.themeId] ?? { tested: 0, detected: 0 }
    row.tested += 1
    if (isDetected) row.detected += 1
    rows[sample.themeId] = row
    evaluated.push({ ...sample, detected: isDetected })
  }
  return { rows, evaluated }
}

export function Reliability() {
  const { s } = useSettings()
  const fr = s.lang === 'fr'
  const [rows, setRows] = useState<Record<string, Row>>({})
  const [selected, setSelected] = useState<string[]>(EVAL_THEMES.map((theme) => theme.id))
  const [sampleSize, setSampleSize] = useState<number>(20)
  const [running, setRunning] = useState(false)
  const [message, setMessage] = useState('')
  const [manifest, setManifest] = useState<ReliabilityManifest | null>(null)
  const abort = useRef<AbortController | null>(null)
  useEffect(() => () => abort.current?.abort(), [])

  const toggleTheme = (id: string) => {
    setSelected((current) => current.includes(id)
      ? current.filter((item) => item !== id)
      : [...current, id])
  }

  const run = async () => {
    const controller = new AbortController()
    abort.current = controller
    setRows({})
    setManifest(null)
    const samples: ReliabilitySample[] = []
    setMessage('')
    setRunning(true)
    try {
      const themes = EVAL_THEMES.filter((theme) => selected.includes(theme.id))
      for (const theme of themes) {
        const ids = new Set<string>()
        let detected = 0
        // Lichess peut reproposer un puzzle : on borne le nombre de demandes.
        for (let request = 0; request < sampleSize * 2 && ids.size < sampleSize; request += 1) {
          await new Promise((resolve) => setTimeout(resolve, PAUSE_MS))
          if (controller.signal.aborted) return
          const puzzle = await fetchNextPuzzle(theme.angle, 'normal', controller.signal)
          if (ids.has(puzzle.id)) continue
          ids.add(puzzle.id)
          const isDetected = detectedInPuzzle(puzzle.fen, puzzle.solution).has(theme.id)
          if (isDetected) detected += 1
          samples.push({
            puzzleId: puzzle.id,
            angle: theme.angle,
            themeId: theme.id,
            rating: puzzle.rating,
            fen: puzzle.fen,
            solution: [...puzzle.solution],
            lichessThemes: [...puzzle.themes],
            detected: isDetected,
          })
          setManifest({
            schemaVersion: 1,
            createdAt: new Date().toISOString(),
            source: 'lichess-api-puzzle-next',
            difficulty: 'normal',
            samples: [...samples],
          })
          const row = { tested: ids.size, detected }
          setRows((current) => ({ ...current, [theme.id]: row }))
        }
      }
      setManifest({ schemaVersion: 1, createdAt: new Date().toISOString(), source: 'lichess-api-puzzle-next', difficulty: 'normal', samples: [...samples] })
      setMessage(fr ? 'Mesure terminée.' : 'Measurement complete.')
    } catch (error) {
      if (controller.signal.aborted) return
      const limited = error instanceof PuzzleError && error.code === 'rate-limit'
      setMessage(limited
        ? (fr ? 'Lichess limite les demandes. Les résultats partiels restent affichés ; réessaie dans quelques minutes.' : 'Lichess is rate limiting. Partial results are kept; try again in a few minutes.')
        : (fr ? 'La mesure s’est arrêtée (Lichess injoignable ou réponse illisible).' : 'The measure stopped (Lichess unreachable or unreadable answer).'))
    } finally {
      if (abort.current === controller) abort.current = null
      setRunning(false)
    }
  }

  const cancel = () => abort.current?.abort()

  const replayCorpus = async (file: File) => {
    setRunning(true)
    setRows({})
    setManifest(null)
    setMessage('')
    try {
      const parsed = JSON.parse(await file.text()) as ReliabilityManifest
      if (parsed?.schemaVersion !== 1 || !Array.isArray(parsed.samples)) throw new Error('format')
      const { rows: corpusRows, evaluated } = evaluateCorpus(parsed.samples)
      if (evaluated.length === 0) throw new Error('vide')
      setRows(corpusRows)
      setSelected((current) => {
        const ids = EVAL_THEMES.filter((theme) => corpusRows[theme.id]).map((theme) => theme.id)
        return ids.length > 0 ? ids : current
      })
      setManifest({ schemaVersion: 1, createdAt: new Date().toISOString(), source: 'lichess-api-puzzle-next', difficulty: 'normal', samples: evaluated })
      setMessage(fr ? `Corpus rejoué localement : ${evaluated.length} puzzles évalués sans aucun appel à Lichess.` : `Corpus replayed locally: ${evaluated.length} puzzles evaluated with no Lichess calls.`)
    } catch {
      setMessage(fr ? 'Fichier illisible : il faut l’export JSON du laboratoire (corpus complet).' : 'Unreadable file: the lab JSON export (full corpus) is required.')
    } finally {
      setRunning(false)
    }
  }

  const exportManifest = () => {
    if (!manifest || manifest.samples.length === 0) return
    const blob = new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `tempo-reliability-${manifest.createdAt.slice(0, 10)}.json`
    anchor.click()
    URL.revokeObjectURL(url)
  }

  const precision = useMemo(() => {
    if (!manifest || manifest.samples.length === 0) return null
    return evaluatePrecision(manifest.samples)
  }, [manifest])

  const [engineManifest, setEngineManifest] = useState<EngineCorpusManifest | null>(null)
  const [engineRows, setEngineRows] = useState<CorpusLabSummary | null>(null)
  const [engineRunning, setEngineRunning] = useState(false)
  const [engineMessage, setEngineMessage] = useState('')
  const [engineProgress, setEngineProgress] = useState('')
  // Chaque exécution du labo est une mesure conservée localement : l'historique
  // permet de voir la progression (allumés, preuves, couverture des coups silencieux).
  const [engineHistory, setEngineHistory] = useState<EngineCorpusRun[]>(() => loadEngineCorpusRuns())

  const runEngineLab = async () => {
    setEngineRunning(true)
    setEngineMessage('')
    setEngineProgress('')
    setEngineManifest(null)
    setEngineRows(null)
    try {
      const games = loadGames()
      if (games.length === 0) {
        setEngineMessage(fr
          ? 'Aucune partie analysée trouvée : importe puis analyse d’abord quelques parties depuis l’onglet Parties.'
          : 'No analysed games found: import and analyse some games from the Games tab first.')
        return
      }
      const built = await buildEngineCorpus(games, (done, total) => setEngineProgress(fr ? `${done} / ${total} parties` : `${done} / ${total} games`))
      if (built.samples.length === 0) {
        setEngineMessage(fr
          ? 'Aucune position exploitable : les parties analysées ne contiennent pas de variante Stockfish enregistrée (analyses anciennes). Relance une analyse récente pour les alimenter.'
          : 'No usable positions: the analysed games lack saved Stockfish lines (older analyses). Re-run a recent analysis to fill them.')
        return
      }
      setEngineManifest(built)
      const summary = summarizeEngineCorpus(built.samples)
      setEngineRows(summary)
      try {
        const run = await recordEngineCorpusRun(built.samples.length, summary)
        setEngineHistory([...loadEngineCorpusRuns()])
        setEngineMessage(fr
          ? `Corpus construit : ${built.samples.length} positions depuis ${games.length} parties analysées. Mesure enregistrée (${new Date(run.recordedAt).toLocaleTimeString(fr ? 'fr-FR' : 'en-US')}).`
          : `Corpus built: ${built.samples.length} positions from ${games.length} analysed games. Run recorded (${new Date(run.recordedAt).toLocaleTimeString('en-US')}).`)
      } catch {
        setEngineMessage(fr
          ? `Corpus construit : ${built.samples.length} positions depuis ${games.length} parties analysées (mesure non enregistrée).`
          : `Corpus built: ${built.samples.length} positions from ${games.length} analysed games (run not recorded).`)
      }
    } catch {
      setEngineMessage(fr ? 'Le labo maison a échoué : données de parties illisibles.' : 'The home lab failed: unreadable game data.')
    } finally {
      setEngineRunning(false)
      setEngineProgress('')
    }
  }

  const replayEngineLab = async (file: File) => {
    setEngineRunning(true)
    setEngineMessage('')
    try {
      const built = replayEngineCorpus(JSON.parse(await file.text()))
      if (built.samples.length === 0) throw new Error('vide')
      setEngineManifest(built)
      setEngineRows(summarizeEngineCorpus(built.samples))
      setEngineMessage(fr
        ? `Corpus rejoué localement : ${built.samples.length} positions évaluées.`
        : `Corpus replayed locally: ${built.samples.length} positions evaluated.`)
    } catch {
      setEngineMessage(fr ? 'Fichier illisible : il faut l’export JSON du labo parties réelles.' : 'Unreadable file: the real-games lab JSON export is required.')
    } finally {
      setEngineRunning(false)
    }
  }

  const exportEngineManifest = () => {
    if (!engineManifest || engineManifest.samples.length === 0) return
    const blob = new Blob([JSON.stringify(engineManifest, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `tempo-engine-corpus-${engineManifest.createdAt.slice(0, 10)}.json`
    anchor.click()
    URL.revokeObjectURL(url)
  }

  return (
    <main className="page" style={{ maxWidth: 800 }}>
      <h1 style={{ fontSize: 32 }}>{fr ? 'Fiabilité de la détection' : 'Detection reliability'}</h1>
      <p className="muted">
        {fr
          ? 'Choisis les motifs à contrôler et la taille de l’échantillon. Tempo compare ses détecteurs aux thèmes annoncés par les puzzles Lichess.'
          : 'Choose which motifs to check and the sample size. Tempo compares its detectors with the themes attached to Lichess puzzles.'}
      </p>

      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap' }}>
          <span>{fr ? 'Valider les finales sur de vraies parties Chess.com' : 'Validate endgames on real Chess.com games'}</span>
          <Link to="/fiabilite-finales" className="btn ghost">{fr ? 'Ouvrir le laboratoire' : 'Open lab'}</Link>
        </div>
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap' }}>
          <span>{fr ? 'Références tactiques sur des parties analysées' : 'Tactical references from analysed games'}</span>
          <Link to="/fiabilite-tactique" className="btn ghost">{fr ? 'Fourchettes · ouvrir le laboratoire' : 'Forks · open the lab'}</Link>
        </div>
        <h2 style={{ fontSize: 18, margin: 0 }}>{fr ? 'Thèmes à tester' : 'Themes to test'}</h2>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button className="btn ghost" type="button" disabled={running} onClick={() => setSelected(EVAL_THEMES.map((theme) => theme.id))}>
            {fr ? 'Tout sélectionner' : 'Select all'}
          </button>
          <button className="btn ghost" type="button" disabled={running} onClick={() => setSelected([])}>
            {fr ? 'Tout désélectionner' : 'Clear selection'}
          </button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10 }}>
          {EVAL_THEMES.map((theme) => (
            <label key={theme.id} className="row" style={{ gap: 8, alignItems: 'center' }}>
              <input
                type="checkbox"
                checked={selected.includes(theme.id)}
                disabled={running}
                onChange={() => toggleTheme(theme.id)}
              />
              <span>{theme[s.lang]}</span>
            </label>
          ))}
        </div>
        <h2 style={{ fontSize: 18, margin: '8px 0 0' }}>{fr ? 'Puzzles par thème' : 'Puzzles per theme'}</h2>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          {RELIABILITY_SAMPLE_SIZES.map((size) => (
            <button
              key={size}
              type="button"
              className={sampleSize === size ? 'btn' : 'btn ghost'}
              disabled={running}
              aria-pressed={sampleSize === size}
              onClick={() => setSampleSize(size)}
            >
              {size}
            </button>
          ))}
        </div>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button className="btn" type="button" onClick={run} disabled={running || selected.length === 0}>
            {running ? (fr ? 'Mesure en cours…' : 'Measuring…') : (fr ? 'Lancer le test' : 'Run test')}
          </button>
          {running && <button className="btn ghost" type="button" onClick={cancel}>{fr ? 'Arrêter' : 'Stop'}</button>}
          <label className="btn ghost" style={{ cursor: running ? 'not-allowed' : 'pointer', opacity: running ? 0.5 : 1 }}>
            {fr ? 'Rejouer un corpus (instantané)' : 'Replay a corpus (instant)'}
            <input
              type="file"
              accept="application/json,.json"
              disabled={running}
              style={{ display: 'none' }}
              onChange={(event) => {
                const file = event.target.files?.[0]
                if (file) void replayCorpus(file)
                event.target.value = ''
              }}
            />
          </label>
        </div>
      </section>

      <section className="card">
        <h2 style={{ fontSize: 18, marginTop: 0 }}>{fr ? 'Résultats par thème' : 'Results by theme'}</h2>
        {EVAL_THEMES.filter((theme) => selected.includes(theme.id)).map((theme) => {
          const row = rows[theme.id]
          const rate = row && row.tested > 0 ? Math.round((row.detected / row.tested) * 100) : null
          return (
            <div className="ranking-row" key={theme.id}>
              <span className="ranking-name">{theme[s.lang]}</span>
              <span className="mono strong">
                {row ? `${row.detected} / ${row.tested} · ${rate} %` : '—'}
              </span>
            </div>
          )
        })}
        {Object.keys(rows).length === 0 && (
          <p className="muted">{fr ? 'Aucun résultat pour le moment.' : 'No results yet.'}</p>
        )}
      </section>

      {precision && (
        <section className="card">
          <h2 style={{ fontSize: 18, marginTop: 0 }}>{fr ? 'Précision — faux positifs' : 'Precision — false positives'}</h2>
          {EVAL_THEMES.filter((theme) => selected.includes(theme.id) && precision[theme.id].negatives > 0).map((theme) => {
            const row: PrecisionRow = precision[theme.id]
            const rate = Math.round((row.falsePositives / row.negatives) * 100)
            return (
              <div className="ranking-row" key={theme.id}>
                <span className="ranking-name">{theme[s.lang]}</span>
                <span className="mono strong">
                  {fr ? `${row.falsePositives} / ${row.negatives} · ${rate} %` : `${row.falsePositives} / ${row.negatives} · ${rate}%`}
                </span>
              </div>
            )
          })}
          <p className="muted" style={{ marginBottom: 0 }}>
            {fr
              ? 'Part des puzzles étiquetés avec un autre thème où le détecteur s’allume quand même. Un taux bas protège le Bilan : un faux « occasion manquée » coûte plus cher qu’un motif raté. Ce taux est un maximum : Lichess n’étiquette pas tous les motifs présents, certains croisements sont de vrais motifs non étiquetés.'
              : 'Share of puzzles labelled with another theme where the detector still fires. A low rate protects the Bilan: a false “missed opportunity” costs more than a missed motif. This rate is an upper bound: Lichess does not label every motif present, some cross-fires are real unlabelled motifs.'}
          </p>
        </section>
      )}

      {manifest && manifest.samples.length > 0 && (
        <section className="card">
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div>
              <h2 style={{ fontSize: 18, margin: 0 }}>{fr ? 'Échantillon reproductible' : 'Reproducible sample'}</h2>
              <p className="muted" style={{ marginBottom: 0 }}>
                {fr
                  ? `${manifest.samples.length} positions enregistrées avec leur FEN, solution et résultat.`
                  : `${manifest.samples.length} positions saved with their FEN, solution and result.`}
              </p>
            </div>
            <button className="btn ghost" type="button" onClick={exportManifest}>
              {fr ? 'Exporter le corpus JSON' : 'Export JSON corpus'}
            </button>
          </div>
        </section>
      )}

      <section className="card">
        <h2 style={{ fontSize: 18, marginTop: 0 }}>{fr ? 'Labo parties réelles (moteur)' : 'Real-games lab (engine)'}</h2>
        <p className="muted">
          {fr
            ? 'Ici, pas de puzzles : le corpus est fait de tes propres parties analysées, et la variante Stockfish enregistrée sert de juge. « Allumé » = le détecteur reconnaît un motif sur le meilleur coup. « Prouvé » = la variante montre que ce motif aboutit (gain de matériel ou mat) — le même standard que les annonces du Bilan. Le « sans preuve » est le plafond de bruit des annonces : dans le Bilan, une annonce ne part qu’avec preuve.'
            : 'No puzzles here: the corpus is your own analysed games, and the saved Stockfish line is the judge. “Flagged” = the detector recognises a motif on the best move. “Proved” = the line shows that motif paying off (material gain or mate) — the same standard as Bilan announcements. “No proof” is the announcement noise ceiling: in the Bilan, an announcement only goes out with proof.'}
        </p>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button className="btn ghost" type="button" disabled={engineRunning} onClick={runEngineLab}>
            {fr ? 'Analyser mes parties analysées' : 'Analyse my analysed games'}
          </button>
          <label className="btn ghost" style={{ cursor: 'pointer' }}>
            {fr ? 'Rejouer un export' : 'Replay an export'}
            <input
              type="file"
              accept="application/json"
              style={{ display: 'none' }}
              disabled={engineRunning}
              onChange={(event) => {
                const file = event.target.files?.[0]
                if (file) void replayEngineLab(file)
                event.target.value = ''
              }}
            />
          </label>
          {engineManifest && engineManifest.samples.length > 0 && (
            <button className="btn ghost" type="button" onClick={exportEngineManifest}>
              {fr ? 'Exporter le corpus JSON' : 'Export JSON corpus'}
            </button>
          )}
          {engineProgress && <span className="muted mono">{engineProgress}</span>}
        </div>
        {engineRows && engineManifest && engineManifest.samples.length > 0 && (() => {
          const previous = previousEngineCorpusRun(engineHistory)
          const deltas = previous ? corpusRunDelta(engineRows, previous.summary) : {}
          const formatDelta = (delta?: { flagged: number, proved: number, noise: number }) => {
            if (!delta) return ''
            const parts: string[] = []
            const sign = (value: number) => (value > 0 ? `+${value}` : String(value))
            if (delta.flagged !== 0) parts.push(fr ? `allumés ${sign(delta.flagged)}` : `flagged ${sign(delta.flagged)}`)
            if (delta.proved !== 0) parts.push(fr ? `prouvés ${sign(delta.proved)}` : `proved ${sign(delta.proved)}`)
            if (delta.noise !== 0) parts.push(fr ? `sans preuve ${sign(delta.noise)}` : `no proof ${sign(delta.noise)}`)
            return parts.length ? ` · Δ ${parts.join(', ')} (vs ${new Date(previous!.recordedAt).toLocaleDateString(fr ? 'fr-FR' : 'en-US')})` : ''
          }
          const quietDelta = previous ? engineRows.engineQuietDetected - previous.summary.engineQuietDetected : 0
          return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 12 }}>
            {EVAL_THEMES.map((theme) => {
              const row = engineRows[theme.id]
              const rate = row.flagged > 0 ? Math.round((100 * row.noise) / row.flagged) : null
              return (
                <div key={theme.id} className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                  <span>{theme.fr}</span>
                  <span className="mono strong">
                    {fr
                      ? `allumé ${row.flagged} · prouvé ${row.proved} · sans preuve ${row.noise}${rate === null ? '' : ` · ${rate} %`}${formatDelta(deltas[theme.id])}`
                      : `flagged ${row.flagged} · proved ${row.proved} · no proof ${row.noise}${rate === null ? '' : ` · ${rate}%`}${formatDelta(deltas[theme.id])}`}
                  </span>
                </div>
              )
            })}
            <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
              <span>{fr ? 'Coups silencieux gagnants (étiquette moteur)' : 'Winning quiet moves (engine label)'}</span>
              <span className="mono strong">
                {fr
                  ? `${engineRows.engineQuietDetected} / ${engineRows.engineQuietTotal} vus par le détecteur${previous && quietDelta !== 0 ? ` · Δ ${quietDelta > 0 ? '+' : ''}${quietDelta}` : ''}`
                  : `${engineRows.engineQuietDetected} / ${engineRows.engineQuietTotal} seen by the detector${previous && quietDelta !== 0 ? ` · Δ ${quietDelta > 0 ? '+' : ''}${quietDelta}` : ''}`}
              </span>
            </div>
            {engineHistory.length > 0 && (
              <p className="muted mono" style={{ marginBottom: 0, fontSize: 13 }}>
                {fr ? 'Historique du labo : ' : 'Home lab history: '}
                {engineHistory.slice(-10).map((run) => (
                  <span key={run.recordedAt}>
                    {new Date(run.recordedAt).toLocaleDateString(fr ? 'fr-FR' : 'en-US')}
                    {' · '}{run.sampleCount} {fr ? 'positions' : 'positions'}
                    {' · '}{fr ? 'silencieux' : 'quiet'} {run.summary.engineQuietDetected}/{run.summary.engineQuietTotal}
                    {' — '}
                  </span>
                ))}
              </p>
            )}
            <p className="muted" style={{ marginBottom: 0 }}>
              {fr
                ? 'Limites : les analyses anciennes sans variante enregistrée sont exclues ; une preuve absente peut venir d’une variante tronquée (ce n’est pas une preuve d’absence). Le périmètre est le premier coup de la variante, comme l’occasion manquée du Bilan. Pièce enfermée et déviation n’ont pas d’étiquette moteur : seules leurs lignes « allumé / sans preuve » sont mesurées.'
                : 'Limits: older analyses without a saved line are excluded; a missing proof may come from a truncated line (absence of proof is not proof of absence). The scope is the first move of the line, like the Bilan’s missed opportunity. Trapped piece and deflection have no engine label: only their “flagged / no proof” lines are measured.'}
            </p>
          </div>
          )
        })()}
        {engineMessage && <p role="status" style={{ marginBottom: 0 }}>{engineMessage}</p>}
      </section>

      <section className="card">
        <h2 style={{ fontSize: 18, marginTop: 0 }}>{fr ? 'Comment lire ces résultats' : 'How to read these results'}</h2>
        <p className="muted">
          {fr
            ? 'Ce test mesure un rappel indicatif sur des puzzles Lichess étiquetés : parmi les problèmes associés à un thème, dans combien la solution contient-elle le motif tel que les détecteurs de Tempo le reconnaissent ? Lichess étiquette le puzzle entier, donc la solution est parcourue en entier (le motif peut être au 3e ou 4e coup). Ce n’est ni une précision globale ni un taux de faux positifs.'
            : 'This is an indicative recall check on labelled Lichess puzzles: among puzzles associated with a theme, in how many does the solution contain the motif as Tempo’s detectors recognise it? Lichess labels the whole puzzle, so the full solution is scanned (the motif may appear on the 3rd or 4th move). It is not overall accuracy or a false-positive rate.'}
        </p>
        <p className="muted">
          {fr
            ? 'Deux limites connues. Les thèmes géométriques (fourchette, clouage, enfilade, échec double, promotion) se prêtent bien à la comparaison. Les coups silencieux et les déviations de Lichess décrivent souvent des rôles dans une combinaison (zugzwang, échec qui dévie le roi dans un mat forcé) : sans moteur, Tempo ne reconnaît que les formes géométriques pures, et ces scores restent volontairement bas.'
            : 'Two known limits. Geometric themes (fork, pin, skewer, double check, promotion) compare well. Lichess quiet moves and deflections often describe a role inside a combination (zugzwang, a check that deflects the king in a forced mate): without an engine, Tempo only recognises pure geometric forms, and those scores stay low on purpose.'}
        </p>
        <p className="muted">
          {fr
            ? 'Les thèmes sans banque de puzzles adaptée ne sont pas déclarés fiables ou non fiables pour autant. Ils devront être évalués avec des positions de référence annotées, positives et négatives, puis avec des exemples issus des parties Chess.com.'
            : 'Themes without a suitable puzzle bank are not considered reliable or unreliable by default. They need annotated positive and negative reference positions, followed by examples from Chess.com games.'}
        </p>
      </section>
      {message && <p role="status">{message}</p>}
    </main>
  )
}
