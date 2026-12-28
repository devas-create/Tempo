import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useSettings } from '../SettingsProvider'
import { detectedInPuzzle, EVAL_THEMES, RELIABILITY_SAMPLE_SIZES } from '../analysis/detectorEval'
import { fetchNextPuzzle, PuzzleError } from '../data/lichessPuzzles'

/** Pause entre deux demandes, pour rester raisonnable avec Lichess. */
const PAUSE_MS = 1200

type Row = { tested: number; detected: number }

export function Reliability() {
  const { s } = useSettings()
  const fr = s.lang === 'fr'
  const [rows, setRows] = useState<Record<string, Row>>({})
  const [selected, setSelected] = useState<string[]>(EVAL_THEMES.map((theme) => theme.id))
  const [sampleSize, setSampleSize] = useState<number>(20)
  const [running, setRunning] = useState(false)
  const [message, setMessage] = useState('')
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
          if (detectedInPuzzle(puzzle.fen, puzzle.solution).has(theme.id)) detected += 1
          const row = { tested: ids.size, detected }
          setRows((current) => ({ ...current, [theme.id]: row }))
        }
      }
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

      <section className="card">
        <h2 style={{ fontSize: 18, marginTop: 0 }}>{fr ? 'Comment lire ces résultats' : 'How to read these results'}</h2>
        <p className="muted">
          {fr
            ? 'Ce test mesure un rappel indicatif sur des puzzles Lichess étiquetés : parmi les problèmes associés à un thème, combien Tempo reconnaît-il comme occasions manquées ? Ce n’est ni une précision globale ni un taux de faux positifs.'
            : 'This is an indicative recall check on labelled Lichess puzzles: among puzzles associated with a theme, how many does Tempo recognise as missed opportunities? It is not overall accuracy or a false-positive rate.'}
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
