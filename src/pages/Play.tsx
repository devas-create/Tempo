import { useEffect, useMemo, useRef, useState } from 'react'
import { Chess } from 'chess.js'
import { Link } from 'react-router-dom'
import { useSettings } from '../SettingsProvider'
import { Board } from '../components/Board'
import { chooseBotMove } from '../engine/shared'
import { loadBotGames, saveBotGame, type BotGameRecord, type BotGameResult } from '../data/botGames'
import type { MsgKey } from '../i18n'

type Difficulty = 'beginner' | 'casual' | 'club' | 'strong'
type Personality = 'balanced' | 'aggressive' | 'solid' | 'tactical' | 'positional' | 'unpredictable'
type Color = 'white' | 'black'
type Phase = 'setup' | 'playing' | 'finished'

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

  const recommendedLevel = useMemo<Difficulty>(() => {
    const order: Difficulty[] = ['beginner', 'casual', 'club', 'strong']
    let recommended: Difficulty = 'beginner'
    for (let i = 0; i < order.length; i += 1) {
      const levelGames = history.filter((item) => item.difficulty === order[i])
      const wins = levelGames.filter((item) => item.result === 'win').length
      if (levelGames.length >= 2 && wins / levelGames.length >= 0.5) {
        recommended = order[Math.min(i + 1, order.length - 1)]
      }
    }
    return recommended
  }, [history])

  useEffect(() => () => {
    sessionRef.current += 1
    if (timerRef.current !== null) window.clearTimeout(timerRef.current)
  }, [])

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
      const uci = choosePersonalityMove(game, candidates, personality) ?? analysis.best
      if (!uci) throw new Error('The engine returned no move')
      const move = game.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || undefined })
      if (!move) throw new Error('The engine returned an illegal move')
      setFen(game.fen())
      setMoves(game.history())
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
          </div>
          <div className="row" style={{ gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
            <span className="pill">{t('bot.recommended')} : {t(LEVEL_KEYS[recommendedLevel])}</span>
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
              <span className="pill">{t(LEVEL_KEYS[difficulty])} · {t(PERSONALITY_NAME_KEYS[personality])}</span>
            </div>
            <Board fen={fen} flip={playerColor === 'black'} onMove={phase === 'playing' && !thinking ? playHumanMove : undefined} />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <span className="muted" role="status">{gameStatus}</span>
              {phase === 'playing'
                ? <button className="btn ghost" onClick={resign}>{t('bot.resign')}</button>
                : <button className="btn" onClick={() => startGame()}>{t('bot.playAgain')}</button>}
            </div>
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
