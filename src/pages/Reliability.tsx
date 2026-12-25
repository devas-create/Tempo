import { useEffect, useRef, useState } from 'react'
import { useSettings } from '../SettingsProvider'
import { detectedInPuzzle, EVAL_THEMES } from '../analysis/detectorEval'
import { fetchNextPuzzle, PuzzleError } from '../data/lichessPuzzles'

const PER_THEME = 20
/** Pause entre deux demandes, pour rester raisonnable avec Lichess. */
const PAUSE_MS = 1200

type Row = { tested: number; seen: number }

export function Reliability() {
  const { s } = useSettings()
  const fr = s.lang === 'fr'
  const [rows, setRows] = useState<Record<string, Row>>({})
  const [running, setRunning] = useState(false)
  const [message, setMessage] = useState('')
  const abort = useRef<AbortController | null>(null)
  useEffect(() => () => abort.current?.abort(), [])

  const run = async () => {
    const controller = new AbortController()
    abort.current = controller
    setRows({})
    setMessage('')
    setRunning(true)
    try {
      for (const theme of EVAL_THEMES) {
        const ids = new Set<string>()
        let seen = 0
        // Lichess peut reproposer un puzzle : on borne le nombre de demandes.
        for (let request = 0; request < PER_THEME * 2 && ids.size < PER_THEME; request += 1) {
          await new Promise((resolve) => setTimeout(resolve, PAUSE_MS))
          if (controller.signal.aborted) return
          const puzzle = await fetchNextPuzzle(theme.angle, 'normal', controller.signal)
          if (ids.has(puzzle.id)) continue
          ids.add(puzzle.id)
          if (detectedInPuzzle(puzzle.fen, puzzle.solution).has(theme.id)) seen += 1
          const row = { tested: ids.size, seen }
          setRows((current) => ({ ...current, [theme.id]: row }))
        }
      }
      setMessage(fr ? 'Mesure terminée : envoie une capture de ce tableau.' : 'Done: send a screenshot of this table.')
    } catch (error) {
      if (controller.signal.aborted) return
      const limited = error instanceof PuzzleError && error.code === 'rate-limit'
      setMessage(limited
        ? (fr ? 'Lichess limite les demandes. Les résultats partiels restent affichés ; réessaie dans quelques minutes.' : 'Lichess is rate limiting. Partial results are kept; try again in a few minutes.')
        : (fr ? 'La mesure s’est arrêtée (Lichess injoignable ou réponse illisible).' : 'The measure stopped (Lichess unreachable or unreadable answer).'))
    } finally {
      setRunning(false)
    }
  }

  return (
    <main className="page" style={{ maxWidth: 800 }}>
      <h1 style={{ fontSize: 32 }}>{fr ? 'Fiabilité de la détection' : 'Detection reliability'}</h1>
      <p className="muted">
        {fr
          ? `Tempo essaie de reconnaître le motif sur ${PER_THEME} puzzles Lichess par thème. Compte quelques minutes et garde cette page ouverte.`
          : `Tempo tries to recognise the theme in ${PER_THEME} Lichess puzzles each. It takes a few minutes; keep this page open.`}
      </p>
      <button className="btn" style={{ alignSelf: 'flex-start' }} onClick={run} disabled={running}>
        {running ? (fr ? 'Mesure en cours…' : 'Measuring…') : (fr ? 'Mesurer la fiabilité' : 'Measure reliability')}
      </button>
      <section className="card">
        {EVAL_THEMES.map((theme) => {
          const row = rows[theme.id]
          return (
            <div className="ranking-row" key={theme.id}>
              <span className="ranking-name">{theme[s.lang]}</span>
              <span className="mono strong">{row ? `${row.seen} / ${row.tested}` : '—'}</span>
            </div>
          )
        })}
      </section>
      {message && <p role="status">{message}</p>}
    </main>
  )
}
