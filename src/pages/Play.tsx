import { useEffect, useMemo, useRef, useState } from 'react'
import { Chess } from 'chess.js'
import { Link } from 'react-router-dom'
import { useSettings } from '../SettingsProvider'
import { Board } from '../components/Board'
import { chooseBotMove } from '../engine/shared'
import { loadBotGames, saveBotGame, type BotGameRecord, type BotGameResult } from '../data/botGames'
import { loadGames } from '../data/games'
import { buildTrainingRecommendations } from '../analysis/trainingRecommendations'
import { detectSkillDiagnostics, type DiagnosticThemeId } from '../analysis/skillDiagnostics'
import { pickAutoTheme, suggestBotLevel } from '../analysis/adaptiveBots'
import { estimateRealLevel } from '../analysis/realLevel'
import { detectForkAfterMove } from '../analysis/tacticalThemes'
import { detectPinsAfterMove } from '../analysis/tacticalPins'
import { detectDiscoveredAttackAfterMove, detectSkewerAfterMove } from '../analysis/tacticalPatterns'
import { winPercent } from '../analysis/winPercent'
import { explainMoveDetailed, type Explanation } from '../analysis/moveExplanations'
import { classifyDrop, type ErrorCategory } from '../chess/parse'
import { principalVariationSan } from '../analysis/moveReview'
import { toWhiteCp, type EngineScore } from '../engine/stockfish'
import type { MsgKey } from '../i18n'
import { localSan } from '../analysis/explanationText'

type Difficulty = 'beginner' | 'casual' | 'club' | 'strong'
type Personality = 'balanced' | 'aggressive' | 'solid' | 'tactical' | 'positional' | 'unpredictable'
type Color = 'white' | 'black'
type Phase = 'setup' | 'playing' | 'finished'
type FocusTheme = Extract<DiagnosticThemeId, 'fork' | 'pin' | 'hanging-piece' | 'mate' | 'skewer' | 'discovered-attack'>
type Focus = 'none' | 'auto' | FocusTheme

const FOCUS_THEMES: FocusTheme[] = ['fork', 'pin', 'hanging-piece', 'mate', 'skewer', 'discovered-attack']
const FOCUS_KEYS: Record<FocusTheme, MsgKey> = {
  fork: 'bot.focus.fork',
  pin: 'bot.focus.pin',
  'hanging-piece': 'bot.focus.hanging',
  mate: 'bot.focus.mate',
  skewer: 'bot.focus.skewer',
  'discovered-attack': 'bot.focus.discovered',
}

const LEVELS: Record<Difficulty, { depth: number; skill: number; elo: string }> = {
  beginner: { depth: 5, skill: 0, elo: '≈ 800' },
  casual: { depth: 8, skill: 5, elo: '≈ 1200' },
  club: { depth: 10, skill: 10, elo: '≈ 1600' },
  strong: { depth: 13, skill: 17, elo: '≈ 2000' },
}
const LEVEL_KEYS: Record<Difficulty, MsgKey> = {
  beginner: 'bot.level.beginner',
  casual: 'bot.level.casual',
  club: 'bot.level.club',
  strong: 'bot.level.strong',
}
const PERSONALITY_KEYS: Record<Personality, MsgKey> = {
  balanced: 'bot.personality.balanced',
  aggressive: 'bot.personality.aggressive',
  solid: 'bot.personality.solid',
  tactical: 'bot.personality.tactical',
  positional: 'bot.personality.positional',
  unpredictable: 'bot.personality.unpredictable',
}
const PERSONALITY_NAME_KEYS: Record<Personality, MsgKey> = {
  balanced: 'bot.name.balanced',
  aggressive: 'bot.name.aggressive',
  solid: 'bot.name.solid',
  tactical: 'bot.name.tactical',
  positional: 'bot.name.positional',
  unpredictable: 'bot.name.unpredictable',
}
const PERSONALITY_DESC_KEYS: Record<Personality, MsgKey> = {
  balanced: 'bot.desc.balanced',
  aggressive: 'bot.desc.aggressive',
  solid: 'bot.desc.solid',
  tactical: 'bot.desc.tactical',
  positional: 'bot.desc.positional',
  unpredictable: 'bot.desc.unpredictable',
}
const RESULT_KEYS: Record<BotGameResult, MsgKey> = {
  win: 'bot.result.win',
  loss: 'bot.result.loss',
  draw: 'bot.result.draw',
}

interface CoachFeedback {
  category: ErrorCategory | null
  dropWinPct: number
  yourSan: string
  bestSan?: string
  bestPvSan?: string[]
}

interface CoachEval extends EngineScore {
  fen: string
}

function choosePersonalityMove(
  game: Chess,
  candidates: Array<{ cp: number; mate: number | null; best: string; pv: string[] }>,
  personality: Personality,
): string | undefined {
  if (candidates.length <= 1 || personality === 'balanced') return candidates[0]?.best
  const scoreOf = (candidate: typeof candidates[number]) =>
    candidate.mate === null ? candidate.cp : candidate.mate > 0 ? 10000 : -10000
  const bestScore = scoreOf(candidates[0])
  const viable = candidates.filter((candidate) => scoreOf(candidate) >= bestScore - 180)
  const ranked = viable.map((candidate) => {
    const next = new Chess(game.fen())
    const move = next.move({
      from: candidate.best.slice(0, 2),
      to: candidate.best.slice(2, 4),
      promotion: candidate.best[4] || undefined,
    })
    if (!move) return { candidate, preference: -1000 }
    let preference = 0
    const capture = !!move.captured
    const check = next.isCheck()
    const file = move.to.charCodeAt(0) - 97
    const rank = Number(move.to[1]) - 1
    const centerDistance = Math.abs(3.5 - file) + Math.abs(3.5 - rank)
    if (personality === 'aggressive') {
      preference += capture ? 65 : 0
      preference += check ? 100 : 0
      preference += move.promotion ? 250 : 0
    } else if (personality === 'tactical') {
      preference += capture ? 90 : 0
      preference += check ? 85 : 0
      preference += move.promotion ? 300 : 0
      preference += capture && check ? 45 : 0
    } else if (personality === 'solid') {
      preference += move.san.includes('O-O') ? 65 : 0
      preference -= move.piece === 'k' ? 35 : 0
      const forcingReplies = next.moves({ verbose: true })
        .filter((reply) => reply.san.includes('+') || reply.san.includes('x')).length
      preference -= forcingReplies * 7
      preference += capture ? 8 : 0
    } else if (personality === 'positional') {
      preference += Math.max(0, 4 - centerDistance) * 13
      preference += move.piece === 'n' || move.piece === 'b' ? 18 : 0
      preference += move.san.includes('O-O') ? 45 : 0
      preference -= check ? 4 : 0
    } else if (personality === 'unpredictable') {
      preference += Math.random() * 100
    }
    const enginePenalty = candidate.mate === null ? Math.max(0, bestScore - candidate.cp) * 0.35 : 0
    return { candidate, preference: preference - enginePenalty }
  }).sort((a, b) => b.preference - a.preference)
  return ranked[0]?.candidate.best ?? candidates[0]?.best
}

function createsMotif(fen: string, uci: string, theme: FocusTheme): boolean {
  try {
    switch (theme) {
      case 'fork':
        return detectForkAfterMove(fen, uci) !== null
      case 'pin':
        return detectPinsAfterMove(fen, uci).length > 0
      case 'skewer':
        return detectSkewerAfterMove(fen, uci) !== null
      case 'discovered-attack':
        return detectDiscoveredAttackAfterMove(fen, uci) !== null
      case 'mate': {
        const next = new Chess(fen)
        const move = next.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || undefined })
        return !!move && next.isCheck()
      }
      case 'hanging-piece': {
        const next = new Chess(fen)
        const move = next.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || undefined })
        if (!move) return false
        const botColor = next.turn() === 'w' ? 'b' : 'w'
        const playerSide = botColor === 'w' ? 'b' : 'w'
        for (const row of next.board()) {
          for (const cell of row) {
            if (!cell || cell.color !== playerSide) continue
            if (next.attackers(cell.square, botColor).length > 0 && next.attackers(cell.square, playerSide).length === 0) return true
          }
        }
        return false
      }
    }
  } catch {
    return false
  }
}

export function chooseTrainingMove(
  game: Chess,
  candidates: Array<{ cp: number; mate: number | null; best: string; pv: string[] }>,
  theme: FocusTheme,
): string | undefined {
  if (candidates.length <= 1) return undefined
  const scoreOf = (candidate: typeof candidates[number]) =>
    candidate.mate === null ? candidate.cp : candidate.mate > 0 ? 10000 : -10000
  const bestScore = scoreOf(candidates[0])
  const viable = candidates.filter((candidate) => scoreOf(candidate) >= bestScore - 180)
  let best: { uci: string; bonus: number } | null = null
  for (const candidate of viable) {
    if (!createsMotif(game.fen(), candidate.best, theme)) continue
    const enginePenalty = candidate.mate === null ? Math.max(0, bestScore - candidate.cp) * 0.35 : 0
    const bonus = 500 - enginePenalty
    if (!best || bonus > best.bonus) best = { uci: candidate.best, bonus }
  }
  return best?.uci
}

export function Play() {
  const { s, t } = useSettings()
  const gameRef = useRef<Chess | null>(null)
  const sessionRef = useRef(0)
  const timerRef = useRef<number | null>(null)
  const savedRef = useRef(false)
  const [phase, setPhase] = useState<Phase>('setup')
  const [fen, setFen] = useState(new Chess().fen())
  const [moves, setMoves] = useState<string[]>([])
  const [playerColor, setPlayerColor] = useState<Color>('white')
  const [difficulty, setDifficulty] = useState<Difficulty>('casual')
  const [personality, setPersonality] = useState<Personality>('balanced')
  const [thinking, setThinking] = useState(false)
  const [message, setMessage] = useState('')
  const [history, setHistory] = useState<BotGameRecord[]>(loadBotGames)

  const botRecord = useMemo(() => {
    const record = { wins: 0, draws: 0, losses: 0, games: 0 }
    for (const item of history) {
      if (item.result === 'win') record.wins += 1
      else if (item.result === 'draw') record.draws += 1
      else record.losses += 1
      record.games += 1
    }
    return record
  }, [history])

  // Estimation du niveau réel (parties + problèmes + bots) : elle pilote le niveau de bot conseillé.
  const levelEstimate = useMemo<number | null>(
    () => estimateRealLevel({ games: loadGames().filter((game) => game.timeClass === 'rapid'), botGames: history, chesscomRapid: null }).estimate,
    [history],
  )
  const recommendedLevel = useMemo<Difficulty>(() => suggestBotLevel(levelEstimate, history), [levelEstimate, history])

  // Défauts détectés dans les parties analysées. Recalculé à chaque nouvelle partie :
  // une progression (ou une nouvelle import) change la cible du bot adaptatif.
  const computeWeaknesses = (): FocusTheme[] => {
    try {
      return buildTrainingRecommendations(detectSkillDiagnostics(loadGames()))
        .map((item) => item.themeId)
        .filter((theme): theme is FocusTheme => (FOCUS_THEMES as string[]).includes(theme))
    } catch {
      return []
    }
  }

  const [autoPool, setAutoPool] = useState<FocusTheme[]>(computeWeaknesses)

  const [focus, setFocus] = useState<Focus>('none')
  const [activeTheme, setActiveTheme] = useState<FocusTheme | null>(null)
  const [motifCount, setMotifCount] = useState(0)
  const [coach, setCoach] = useState(false)
  const [coachLine, setCoachLine] = useState<CoachFeedback | null>(null)
  const [coachExplanation, setCoachExplanation] = useState<Explanation | null>(null)
  const [hint, setHint] = useState<string[]>([])
  const [hintLoading, setHintLoading] = useState(false)
  const coachEvalRef = useRef<CoachEval | null>(null)
  const playerFenRef = useRef<string | null>(null)


  useEffect(() => () => {
    sessionRef.current += 1
    if (timerRef.current !== null) window.clearTimeout(timerRef.current)
  }, [])

  const takeback = () => {
    const game = gameRef.current
    if (!game || !coach || phase !== 'playing' || thinking) return
    const playerSide = playerColor === 'white' ? 'w' : 'b'
    if (game.history().length === 0) return
    sessionRef.current += 1
    if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    let undone = 0
    while (game.history().length > 0 && undone < 2) {
      game.undo()
      undone += 1
      if (game.turn() === playerSide) break
    }
    playerFenRef.current = null
    coachEvalRef.current = null
    setCoachLine(null)
    setCoachExplanation(null)
    setHint([])
    setHintLoading(false)
    setMessage('')
    setFen(game.fen())
    setMoves(game.history())
    if (game.turn() !== playerSide) {
      const session = sessionRef.current
      timerRef.current = window.setTimeout(() => { void playBot(session) }, 300)
    }
  }

  const showHint = async () => {
    const game = gameRef.current
    if (!game || !coach || phase !== 'playing' || thinking || hintLoading) return
    if (game.turn() !== (playerColor === 'white' ? 'w' : 'b')) return
    const session = sessionRef.current
    const pre = coachEvalRef.current
    if (pre && pre.fen === game.fen() && pre.best) {
      setHint([pre.best.slice(0, 2)])
      return
    }
    try {
      setHintLoading(true)
      const res = await chooseBotMove(game.fen(), 10, 20, 1)
      if (session === sessionRef.current && gameRef.current === game && res.best) {
        coachEvalRef.current = { ...res, fen: game.fen() }
        setHint([res.best.slice(0, 2)])
      }
    } catch {
      setMessage(t('bot.engineError'))
    } finally {
      if (session === sessionRef.current) setHintLoading(false)
    }
  }

  const finishGame = async (game: Chess, forcedResult?: BotGameResult) => {
    setPhase('finished')
    setThinking(false)
    if (savedRef.current) return
    savedRef.current = true
    let result: BotGameResult = forcedResult ?? 'draw'
    if (!forcedResult && game.isCheckmate()) {
      const winner: Color = game.turn() === 'w' ? 'black' : 'white'
      result = winner === playerColor ? 'win' : 'loss'
    } else if (!forcedResult && !game.isDraw()) {
      result = 'draw'
    }
    const record: BotGameRecord = {
      id: String(Date.now()) + '-' + Math.random().toString(36).slice(2, 8),
      createdAt: Date.now(),
      playerColor,
      difficulty,
      personality,
      focus: activeTheme ?? undefined,
      coach,
      result,
      pgn: game.pgn(),
      moves: game.history(),
    }
    try {
      await saveBotGame(record)
      setHistory(loadBotGames())
    } catch {
      setMessage(t('bot.saveError'))
    }
  }

  const playBot = async (session: number) => {
    const game = gameRef.current
    if (!game || session !== sessionRef.current || game.isGameOver()) return
    setThinking(true)
    setMessage('')
    try {
      const level = LEVELS[difficulty]
      const analysis = await chooseBotMove(game.fen(), level.depth, level.skill, 4)
      if (session !== sessionRef.current || gameRef.current !== game) return
      const candidates = (analysis.lines ?? []).filter((line) => line.best)
      const personalityUci = choosePersonalityMove(game, candidates, personality) ?? analysis.best
      const preMoveFen = game.fen()
      const uci = (activeTheme ? chooseTrainingMove(game, candidates, activeTheme) : undefined) ?? personalityUci
      if (!uci) throw new Error('The engine returned no move')
      const move = game.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || undefined })
      if (!move) throw new Error('The engine returned an illegal move')
      if (activeTheme && createsMotif(preMoveFen, uci, activeTheme)) setMotifCount((count) => count + 1)
      setFen(game.fen())
      setMoves(game.history())
      if (coach) {
        const pre = coachEvalRef.current
        const fen0 = playerFenRef.current
        if (pre && fen0 && pre.fen === fen0) {
          const playerSide = playerColor === 'white' ? 'w' : 'b'
          const before = toWhiteCp(pre, playerSide)
          const after = toWhiteCp(analysis, playerSide === 'w' ? 'b' : 'w')
          const dropWinPct = Math.max(0, winPercent(before) - winPercent(after))
          let bestSan: string | undefined
          try {
            bestSan = pre.best
              ? new Chess(pre.fen).move({ from: pre.best.slice(0, 2), to: pre.best.slice(2, 4), promotion: pre.best[4] || undefined })?.san
              : undefined
          } catch {
            bestSan = undefined
          }
          setCoachLine({
            category: classifyDrop(dropWinPct),
            dropWinPct,
            yourSan: move.san,
            bestSan,
            bestPvSan: bestSan ? principalVariationSan(pre.fen, pre.lines?.[0]?.pv, 4) : undefined,
          })
          setCoachExplanation(explainMoveDetailed(s.lang, {
            fen: fen0,
            san: move.san,
            bestSan,
            bestUci: pre.best,
            bestMate: pre.mate && pre.mate > 0 ? pre.mate : undefined,
            bestPv: pre.lines?.[0]?.pv,
            replyPv: analysis.lines?.[0]?.pv ?? analysis.pv,
            strict: true,
            beforeCp: before,
            afterCp: after,
            color: playerColor,
            ply: game.history().length - 1,
            level: s.target,
            withMeasure: false,
          }))
        } else {
          setCoachLine(null)
          setCoachExplanation(null)
        }
        setHint([])
        if (!game.isGameOver()) {
          void chooseBotMove(game.fen(), 10, 20, 1).then((pre) => {
            if (session === sessionRef.current && gameRef.current === game) coachEvalRef.current = { ...pre, fen: game.fen() }
          }).catch(() => undefined)
        }
      }
      if (game.isGameOver()) await finishGame(game)
    } catch {
      if (session === sessionRef.current) setMessage(t('bot.engineError'))
    } finally {
      if (session === sessionRef.current && gameRef.current === game) setThinking(false)
    }
  }

  const startGame = (color = playerColor, level = difficulty, style = personality) => {
    sessionRef.current += 1
    const session = sessionRef.current
    if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    const game = new Chess()
    gameRef.current = game
    savedRef.current = false
    setPlayerColor(color)
    setDifficulty(level)
    setPersonality(style)
    const pool = computeWeaknesses()
    setAutoPool(pool)
    setActiveTheme(focus === 'auto' ? pickAutoTheme(pool, history) : focus === 'none' ? null : focus)
    setMotifCount(0)
    setCoachLine(null)
    setCoachExplanation(null)
    setHint([])
    setHintLoading(false)
    coachEvalRef.current = null
    playerFenRef.current = null
    setFen(game.fen())
    setMoves([])
    setMessage('')
    setPhase('playing')
    setThinking(color === 'black')
    if (color === 'black') {
      timerRef.current = window.setTimeout(() => { void playBot(session) }, 180)
    }
  }

  const playHumanMove = (from: string, to: string, promotion?: string): boolean => {
    const game = gameRef.current
    if (!game || phase !== 'playing' || thinking || game.turn() !== (playerColor === 'white' ? 'w' : 'b')) return false
    try {
      if (coach) {
        playerFenRef.current = game.fen()
        setHint([])
      }
      const move = game.move({ from, to, promotion })
      if (!move) return false
      setFen(game.fen())
      setMoves(game.history())
      if (game.isGameOver()) {
        void finishGame(game)
      } else {
        setThinking(true)
        const session = sessionRef.current
        timerRef.current = window.setTimeout(() => { void playBot(session) }, 180)
      }
      return true
    } catch {
      return false
    }
  }

  const resign = () => {
    const game = gameRef.current
    if (!game || phase !== 'playing') return
    sessionRef.current += 1
    if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    void finishGame(game, 'loss')
  }

  const currentGame = gameRef.current
  const isPlayerTurn = currentGame && currentGame.turn() === (playerColor === 'white' ? 'w' : 'b')
  const gameStatus = phase !== 'playing'
    ? phase === 'finished' ? t('bot.finished') : t('bot.ready')
    : thinking ? t('bot.thinking')
      : currentGame?.isCheck() ? t('bot.check')
        : isPlayerTurn ? t('bot.yourTurn') : t('bot.botTurn')

  return (
    <main className="page" style={{ maxWidth: 1120 }}>
      <div>
        <h1 style={{ fontSize: 36 }}>{t('nav.play')}</h1>
        <p className="muted" style={{ maxWidth: 700, margin: '6px 0 0' }}>{t('bot.intro')}</p>
      </div>

      {phase !== 'playing' && (
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <h2 style={{ fontSize: 21 }}>{phase === 'finished' ? t('bot.rematch') : t('bot.newGame')}</h2>
          <div className="row" style={{ gap: 20 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 7, flex: '1 1 180px' }}>
              <span className="muted">{t('bot.color')}</span>
              <select value={playerColor} onChange={(event) => setPlayerColor(event.target.value as Color)}
                style={{ padding: 11, borderRadius: 9, background: 'var(--bg)', color: 'var(--ink)', border: '1px solid var(--line)' }}>
                <option value="white">{t('bot.white')}</option>
                <option value="black">{t('bot.black')}</option>
              </select>
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 7, flex: '1 1 180px' }}>
              <span className="muted">{t('bot.level')}</span>
              <select value={difficulty} onChange={(event) => setDifficulty(event.target.value as Difficulty)}
                style={{ padding: 11, borderRadius: 9, background: 'var(--bg)', color: 'var(--ink)', border: '1px solid var(--line)' }}>
                {(Object.keys(LEVEL_KEYS) as Difficulty[]).map((level) => (
                  <option key={level} value={level}>{t(LEVEL_KEYS[level])} · {LEVELS[level].elo} Elo</option>
                ))}
              </select>
              <span className="muted" style={{ fontSize: 12 }}>{t('bot.elo')}: {LEVELS[difficulty].elo} Elo</span>
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 7, flex: '1 1 220px' }}>
              <span className="muted">{t('bot.personality')}</span>
              <select value={personality} onChange={(event) => setPersonality(event.target.value as Personality)}
                style={{ padding: 11, borderRadius: 9, background: 'var(--bg)', color: 'var(--ink)', border: '1px solid var(--line)' }}>
                {(Object.keys(PERSONALITY_KEYS) as Personality[]).map((style) => <option key={style} value={style}>{t(PERSONALITY_NAME_KEYS[style])} — {t(PERSONALITY_KEYS[style])}</option>)}
              </select>
              <span className="muted" style={{ fontSize: 12 }}>{t(PERSONALITY_DESC_KEYS[personality])}</span>
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 7, flex: '1 1 220px' }}>
              <span className="muted">{t('bot.focus')}</span>
              <select value={focus} onChange={(event) => setFocus(event.target.value as Focus)}
                style={{ padding: 11, borderRadius: 9, background: 'var(--bg)', color: 'var(--ink)', border: '1px solid var(--line)' }}>
                <option value="none">{t('bot.focus.none')}</option>
                <option value="auto">{t('bot.focus.auto')}{autoPool.length === 0 ? ` — ${t('bot.focus.auto.none')}` : ''}</option>
                {FOCUS_THEMES.map((theme) => <option key={theme} value={theme}>{t(FOCUS_KEYS[theme])}</option>)}
              </select>
              {focus !== 'none' && <span className="muted" style={{ fontSize: 12 }}>{focus === 'auto' ? t('bot.focus.autoWhy') : t('bot.focus.active')}</span>}
            </label>
          </div>
          <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
            <input type="checkbox" checked={coach} onChange={(event) => setCoach(event.target.checked)} style={{ width: 18, height: 18, marginTop: 3 }} />
            <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <b>{t('bot.coach')}</b>
              <span className="muted" style={{ fontSize: 12 }}>{t('bot.coach.desc')}</span>
            </span>
          </label>
          <div className="row" style={{ gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
            <span className="pill">{t('bot.recommended')} : {t(LEVEL_KEYS[recommendedLevel])}</span>
            <span className="muted" style={{ fontSize: 12 }}>
              {levelEstimate !== null
                ? t('bot.recommended.estimate').replace('{n}', String(levelEstimate))
                : t('bot.recommended.results')}
            </span>
            {botRecord.games > 0
              ? <span className="muted">{t('bot.record')} : {botRecord.wins} V · {botRecord.draws} N · {botRecord.losses} D</span>
              : <span className="muted">{t('bot.record.none')}</span>}
          </div>
          <button className="btn" onClick={() => startGame()}>{t('bot.start')}</button>
        </section>
      )}

      {phase !== 'setup' && (
        <section className="grid3 bot-match-layout" style={{ alignItems: 'start' }}>
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <b>{t('bot.you')} · {playerColor === 'white' ? t('bot.white') : t('bot.black')}</b>
              <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {activeTheme && <span className="pill">{t(FOCUS_KEYS[activeTheme])} · {t('bot.train.count')} : {motifCount}</span>}
                <span className="pill">{t(LEVEL_KEYS[difficulty])} · {t(PERSONALITY_NAME_KEYS[personality])}</span>
              </span>
            </div>
            <Board fen={fen} flip={playerColor === 'black'} highlight={hint} onMove={phase === 'playing' && !thinking ? playHumanMove : undefined} />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <span className="muted" role="status">{gameStatus}</span>
              {phase === 'playing'
                ? <button className="btn ghost" onClick={resign}>{t('bot.resign')}</button>
                : <button className="btn" onClick={() => startGame()}>{t('bot.playAgain')}</button>}
            </div>
            {coach && phase === 'playing' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {coachLine && (
                  <div role="status" style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: 10, borderRadius: 9, background: 'var(--bg)', border: '1px solid var(--line)' }}>
                    <b style={coachLine.category ? { color: 'var(--bad)' } : undefined}>
                      {coachLine.category ? t(('bot.coach.' + coachLine.category) as MsgKey) : t('bot.coach.ok')}
                    </b>
                    {coachLine.category && coachLine.bestSan && (
                      <span className="muted" style={{ fontSize: 13 }}>
                        {t('bot.coach.best')} {localSan(s.lang, coachLine.bestSan)}
                        {coachLine.bestPvSan && coachLine.bestPvSan.length > 1 ? ` (${coachLine.bestPvSan.slice(0, 4).map((san) => localSan(s.lang, san)).join(' ')})` : ''}
                      </span>
                    )}
                    {coachExplanation && coachExplanation.facts.length > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 3, marginTop: 4, paddingTop: 6, borderTop: '1px solid var(--line)' }}>
                        {coachExplanation.facts.map((fact, index) => (
                          <p key={index} className="muted" style={{ margin: 0, fontSize: 13 }}>{fact.text}</p>
                        ))}
                      </div>
                    )}
                  </div>
                )}
                <div style={{ display: 'flex', gap: 10 }}>
                  <button className="btn ghost" onClick={() => { void showHint() }} disabled={hintLoading || hint.length > 0}>{t('bot.coach.hint')}</button>
                  <button className="btn ghost" onClick={takeback} disabled={thinking || moves.length === 0}>{t('bot.coach.takeback')}</button>
                </div>
              </div>
            )}
            {message && <div role="alert" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 8 }}><p style={{ color: 'var(--bad)', margin: 0 }}>{message}</p>{phase === 'playing' && <button className="btn ghost" onClick={() => { void playBot(sessionRef.current) }}>{t('bot.retry')}</button>}</div>}
          </div>

          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>
            <h2 style={{ fontSize: 20 }}>{t('bot.moves')}</h2>
            {moves.length === 0 ? <p className="muted" style={{ margin: 0 }}>{t('bot.noMoves')}</p> : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 7, fontFamily: 'JetBrains Mono, monospace', fontSize: 14 }}>
                {Array.from({ length: Math.ceil(moves.length / 2) }, (_, index) => (
                  <div key={index} style={{ display: 'grid', gridTemplateColumns: '34px 1fr 1fr', gap: 10 }}>
                    <span className="muted">{index + 1}.</span>
                    <span>{moves[index * 2]}</span>
                    <span>{moves[index * 2 + 1] ?? ''}</span>
                  </div>
                ))}
              </div>
            )}
            {phase === 'finished' && <p style={{ margin: 0, fontWeight: 600 }}>{t('bot.finished')}</p>}
          </div>
        </section>
      )}

      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
          <h2 style={{ fontSize: 20 }}>{t('bot.history')}</h2>
          <span className="muted" style={{ fontSize: 13 }}>{history.length} {t('bot.games')}</span>
        </div>
        {history.length === 0 ? <p className="muted" style={{ margin: 0 }}>{t('bot.historyEmpty')}</p> : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
            {history.slice(0, 8).map((item) => (
              <div key={item.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center', borderBottom: '1px solid var(--line)', paddingBottom: 9, flexWrap: 'wrap' }}>
                <span>{t(LEVEL_KEYS[item.difficulty as Difficulty] ?? LEVEL_KEYS.casual)} · {t(PERSONALITY_NAME_KEYS[(item.personality as Personality) ?? 'balanced'] ?? PERSONALITY_NAME_KEYS.balanced)} · {item.playerColor === 'white' ? t('bot.white') : t('bot.black')}</span>
                <b>{t(RESULT_KEYS[item.result])}</b>
                <span className="muted" style={{ fontSize: 12 }}>{new Date(item.createdAt).toLocaleDateString(s.lang)}</span>
              </div>
            ))}
          </div>
        )}
      </section>
      <p className="muted" style={{ fontSize: 13, margin: 0 }}>{t('bot.localNote')} <Link to="/reglages" style={{ textDecoration: 'underline' }}>{t('nav.settings')}</Link></p>
    </main>
  )
}
