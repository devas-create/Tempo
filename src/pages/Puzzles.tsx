import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Chess } from 'chess.js'
import { useSettings } from '../SettingsProvider'
import { loadGames } from '../data/games'
import { Board, type Arrow } from '../components/Board'
import { detectSkillDiagnostics } from '../analysis/skillDiagnostics'
import { buildTrainingRecommendations } from '../analysis/trainingRecommendations'
import { rankTrainingThemes } from '../analysis/trainingPlan'
import { PUZZLE_THEMES, choosePuzzlePlan, planForAngle, type PuzzlePlan } from '../analysis/puzzleSelection'
import { computeTacticalRatings } from '../analysis/tacticalRating'
import { fetchNextPuzzle, PuzzleError, type LichessPuzzle } from '../data/lichessPuzzles'
import { loadTrainingAttempts, recordTrainingAttempt, summarizeTrainingProgress } from '../data/trainingProgress'
import type { MsgKey } from '../i18n'

type Phase = 'loading' | 'playing' | 'solved' | 'solution' | 'error'

const REPLY_DELAY_MS = 450
const MAX_FETCHES = 3 // pour éviter un problème déjà fait, sans marteler Lichess

function uciMove(chess: Chess, uci: string) {
  return chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
}

/** Thèmes à travailler en premier : tes faiblesses détectées, puis les résultats aux exercices. */
function priorityThemes(): string[] {
  const recommendations = buildTrainingRecommendations(detectSkillDiagnostics(loadGames()))
  return rankTrainingThemes(recommendations.map((item) => item.themeId), recommendations, summarizeTrainingProgress()).map((item) => item.theme)
}

export function Puzzles() {
  const { t, s } = useSettings()
  const priorities = useMemo(priorityThemes, [])
  const [searchParams] = useSearchParams()
  const requestedTheme = searchParams.get('theme')
  const initialChoice = PUZZLE_THEMES.some((item) => item.angle === requestedTheme) ? requestedTheme! : 'auto'
  const [choice, setChoice] = useState(initialChoice)
  const [phase, setPhase] = useState<Phase>('loading')
  const [errorKey, setErrorKey] = useState<MsgKey>('p.errorNetwork')
  const [plan, setPlan] = useState<PuzzlePlan | null>(null)
  const [puzzle, setPuzzle] = useState<LichessPuzzle | null>(null)
  const [fen, setFen] = useState('')
  const [step, setStep] = useState(0)
  const [hint, setHint] = useState(false)
  const [wrong, setWrong] = useState(false)
  const [reply, setReply] = useState(false)
  const [solutionLine, setSolutionLine] = useState('')
  // Coup précédent affiché en flèche (comme sur Lichess), puis exploration libre en fin de problème.
  const [prevMove, setPrevMove] = useState<{ from: string; to: string } | null>(null)
  const [finalFen, setFinalFen] = useState('')
  const [exploreHistory, setExploreHistory] = useState<string[]>([])

  // Les compteurs lus dans les gestionnaires passent par des refs : ils ne doivent pas être périmés.
  const mistakes = useRef(0)
  const hintUsed = useRef(false)
  const recorded = useRef(false)
  const saving = useRef(false)
  const pendingOutcome = useRef<'independent' | 'assisted' | 'solution' | null>(null)
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const requestId = useRef(0)
  const abort = useRef<AbortController | null>(null)
  const timer = useRef<number | undefined>(undefined)

  const themeName = useCallback((theme: string | null, angle: string) => {
    const known = PUZZLE_THEMES.find((item) => item.angle === angle)
    return known ? known[s.lang] : theme ?? angle
  }, [s.lang])

  const load = useCallback(async (selected: string) => {
    const id = ++requestId.current
    abort.current?.abort()
    window.clearTimeout(timer.current)
    const controller = new AbortController()
    abort.current = controller
    setPhase('loading')
    setWrong(false)
    setReply(false)
    setHint(false)
    mistakes.current = 0
    hintUsed.current = false
    recorded.current = false
    saving.current = false
    pendingOutcome.current = null
    setSaveState('idle')
    setPrevMove(null)
    setFinalFen('')
    setExploreHistory([])

    const attempts = loadTrainingAttempts()
    const progress = summarizeTrainingProgress(attempts)
    // Une note n'oriente la difficulté qu'à partir de cinq problèmes mesurés sur le thème.
    const ratings: Record<string, number> = {}
    for (const item of computeTacticalRatings(attempts).themes) if (item.attempts >= 5) ratings[item.theme] = item.rating
    const nextPlan = selected === 'auto' ? choosePuzzlePlan(priorities, progress, Math.random, ratings) : planForAngle(selected, progress, ratings)
    const done = new Set(attempts.map((attempt) => attempt.exerciseId))
    try {
      let found: LichessPuzzle | null = null
      for (let attempt = 0; attempt < MAX_FETCHES; attempt += 1) {
        const candidate = await fetchNextPuzzle(nextPlan.angle, nextPlan.difficulty, controller.signal)
        found = candidate
        if (!done.has(`lichess:${candidate.id}`)) break
      }
      if (id !== requestId.current || !found) return
      setPlan(nextPlan)
      setPuzzle(found)
      setFen(found.fen)
      setStep(0)
      setPrevMove(found.lastMove ?? null)
      setPhase('playing')
    } catch (error) {
      if (id !== requestId.current || (error instanceof DOMException && error.name === 'AbortError')) return
      const code = error instanceof PuzzleError ? error.code : 'network'
      setErrorKey(code === 'rate-limit' ? 'p.errorRate' : code === 'invalid' ? 'p.errorInvalid' : 'p.errorNetwork')
      setPhase('error')
    }
  }, [priorities])

  useEffect(() => {
    void load(choice)
    return () => {
      requestId.current += 1
      abort.current?.abort()
      window.clearTimeout(timer.current)
    }
  }, [load, choice])

  const record = async (outcome: 'independent' | 'assisted' | 'solution') => {
    if (!puzzle || !plan || recorded.current || saving.current) return
    pendingOutcome.current = outcome
    saving.current = true
    setSaveState('saving')
    const exerciseRequest = requestId.current
    try {
      await recordTrainingAttempt({
        exerciseId: `lichess:${puzzle.id}`,
        theme: plan.theme ?? plan.angle,
        outcome,
        hintUsed: hintUsed.current,
        puzzleRating: puzzle.rating,
      })
      if (exerciseRequest !== requestId.current) return
      recorded.current = true
      setSaveState('saved')
    } catch {
      if (exerciseRequest === requestId.current) setSaveState('error')
    } finally {
      saving.current = false
    }
  }

  const retryRecord = () => {
    if (pendingOutcome.current) void record(pendingOutcome.current)
  }

  const onMove = (from: string, to: string, promotion?: string) => {
    if (phase !== 'playing' || !puzzle || reply) return false
    const game = new Chess(fen)
    try {
      uciMove(game, from + to + (promotion ?? ''))
    } catch {
      return false
    }
    const uci = from + to + (promotion ?? '')
    // Comme sur Lichess, tout mat est accepté même s'il diffère de la solution.
    if (uci !== puzzle.solution[step] && !game.isCheckmate()) {
      mistakes.current += 1
      setWrong(true)
      return false
    }
    setWrong(false)
    setFen(game.fen())
    setPrevMove({ from, to })
    const next = step + 1
    if (next >= puzzle.solution.length || game.isCheckmate()) {
      void record(mistakes.current === 0 && !hintUsed.current ? 'independent' : 'assisted')
      setStep(next)
      setFinalFen(game.fen())
      setPhase('solved')
      return true
    }
    setReply(true)
    timer.current = window.setTimeout(() => {
      try {
        uciMove(game, puzzle.solution[next])
        setFen(game.fen())
        setStep(next + 1)
        setPrevMove({ from: puzzle.solution[next].slice(0, 2), to: puzzle.solution[next].slice(2, 4) })
      } finally {
        setReply(false)
        setHint(false)
      }
    }, REPLY_DELAY_MS)
    return true
  }

  // Après la fin du problème : l'échiquier reste libre pour comprendre la position.
  const onExplore = (from: string, to: string, promotion?: string) => {
    if (phase !== 'solved' && phase !== 'solution') return false
    try {
      const game = new Chess(fen)
      const move = game.move({ from, to, promotion })
      if (!move) return false
      setExploreHistory((history) => [...history, fen])
      setPrevMove({ from: move.from, to: move.to })
      setFen(game.fen())
      return true
    } catch {
      return false
    }
  }
  const undoExplore = () => {
    if (exploreHistory.length === 0) return
    setFen(exploreHistory[exploreHistory.length - 1])
    setExploreHistory((history) => history.slice(0, -1))
    setPrevMove(null)
  }
  const resetExplore = () => {
    if (!finalFen) return
    setFen(finalFen)
    setExploreHistory([])
  }

  const showSolution = () => {
    if (!puzzle) return
    const game = new Chess(fen)
    const line: string[] = []
    for (const uci of puzzle.solution.slice(step)) {
      try {
        line.push(uciMove(game, uci).san)
      } catch {
        break
      }
    }
    setSolutionLine(line.join(' '))
    if (line.length > 0) {
      const history = game.history({ verbose: true })
      const last = history[history.length - 1]
      setPrevMove(last ? { from: last.from, to: last.to } : null)
      setFen(game.fen())
    }
    setFinalFen(game.fen())
    void record('solution')
    setPhase('solution')
  }

  const flip = puzzle ? puzzle.fen.split(' ')[1] === 'b' : false
  const nextUci = puzzle?.solution[step]
  const arrows: Arrow[] = []
  if (prevMove) arrows.push({ from: prevMove.from, to: prevMove.to, color: 'warn' })
  if (phase === 'solution' && nextUci) arrows.push({ from: nextUci.slice(0, 2), to: nextUci.slice(2, 4), color: 'good' })
  const finished = phase === 'solved' || phase === 'solution'

  return (
    <main className="page">
      <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="chart-head">
          <h1 style={{ fontSize: 30 }}>{t('p.title')}</h1>
          <Link className="crumb" to="/exercices">{t('p.back')}</Link>
        </div>
        <p className="muted" style={{ margin: 0 }}>{t('p.intro')}</p>
        <label style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, fontSize: 14 }}>
          <span className="muted">{t('p.theme')}</span>
          <select
            value={choice}
            onChange={(event) => setChoice(event.target.value)}
            style={{ minWidth: 0, maxWidth: '100%', padding: '8px 10px', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--raised)', color: 'var(--ink)', font: "500 14px 'Inter', sans-serif" }}
          >
            <option value="auto">{t('p.auto')}</option>
            {PUZZLE_THEMES.map((item) => <option key={item.angle} value={item.angle}>{item[s.lang]}</option>)}
          </select>
        </label>
      </section>

      {phase === 'loading' && <p className="muted" role="status">{t('p.loading')}</p>}
      {phase === 'error' && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <p style={{ margin: 0 }}>{t(errorKey)}</p>
          <div className="tabrow">
            <button className="btn" onClick={() => void load(choice)}>{t('p.retry')}</button>
            <Link className="btn ghost" to="/exercices">{t('p.back')}</Link>
          </div>
        </div>
      )}

      {puzzle && plan && (phase === 'playing' || finished) && (
        <section className="row" style={{ gap: 28, alignItems: 'flex-start' }}>
          <div className="card board-card">
            <Board
              fen={fen}
              flip={flip}
              highlight={hint && phase === 'playing' && nextUci ? [nextUci.slice(0, 2)] : []}
              arrows={arrows}
              onMove={phase === 'playing' ? onMove : finished ? onExplore : undefined}
            />
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8, padding: '0 4px 2px', fontSize: 14 }}>
              <span style={{ fontWeight: 600 }}>{t(fen.split(' ')[1] === 'b' ? 'x.blackToMove' : 'x.whiteToMove')}</span>
              <span className="muted">{t('p.rating').replace('{n}', String(puzzle.rating))}</span>
            </div>
          </div>
          <div className="side-col">
            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <h2 style={{ fontSize: 20 }}>{t('p.yourMove')}</h2>
              <p className="muted" style={{ margin: 0 }}>
                {t(plan.source === 'weakness' ? 'p.why' : plan.source === 'basics' ? 'p.whyBasics' : 'p.whyFree').replace('{theme}', themeName(plan.theme, plan.angle))}
              </p>
              {wrong && phase === 'playing' && <p role="status" style={{ margin: 0, color: 'var(--bad)' }}>{t('p.wrong')}</p>}
              {phase === 'playing' && (
                <div className="tabrow">
                  <button className="btn ghost" onClick={() => { hintUsed.current = true; setHint(true) }}>{t('x.hint')}</button>
                  <button className="btn ghost" onClick={showSolution}>{t('x.showSolution')}</button>
                </div>
              )}
            </div>
            {finished && (
              <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12, borderColor: phase === 'solved' ? 'var(--good)' : 'var(--warn)' }}>
                <h2 style={{ fontSize: 20 }}>{phase === 'solved' ? t('p.solved') : t('p.solution')}</h2>
                <p style={{ margin: 0 }}>
                  {phase === 'solved'
                    ? (mistakes.current === 0 && !hintUsed.current ? t('p.solvedClean') : t('p.solvedHelped'))
                    : t('p.solutionLine').replace('{line}', solutionLine)}
                </p>
                <p className="muted" style={{ margin: 0 }}>
                  {t('p.themes').replace('{list}', puzzle.themes.map((theme) => PUZZLE_THEMES.find((item) => item.angle === theme)?.[s.lang] ?? theme).join(', '))}
                </p>
                {saveState === 'saving' && <p className="muted" role="status" style={{ margin: 0 }}>{t('p.savePending')}</p>}
                {saveState === 'error' && (
                  <div role="alert" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <p style={{ margin: 0, color: 'var(--bad)' }}>{t('p.saveError')}</p>
                    <button className="btn ghost" onClick={retryRecord}>{t('p.saveRetry')}</button>
                  </div>
                )}
                {saveState === 'saved' && <p className="muted" role="status" style={{ margin: 0 }}>{t('p.saveDone')}</p>}
                <p className="muted" style={{ margin: 0, fontSize: 13 }}>{t('p.exploreHint')}</p>
                <div className="tabrow">
                  <button className="btn ghost" disabled={exploreHistory.length === 0} onClick={undoExplore}>{t('x.exploreUndo')}</button>
                  <button className="btn ghost" disabled={exploreHistory.length === 0} onClick={resetExplore}>{t('x.exploreReset')}</button>
                </div>
                <button className="btn block" disabled={saveState !== 'saved'} onClick={() => void load(choice)}>{t('p.next')}</button>
              </div>
            )}
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>{t('p.source')}</p>
          </div>
        </section>
      )}
    </main>
  )
}
