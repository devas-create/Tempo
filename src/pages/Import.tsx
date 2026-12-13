import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useSettings } from '../SettingsProvider'
import { fetchRecentGames } from '../chess/chesscom'
import { StockfishEngine } from '../engine/stockfish'
import { analyzeGame } from '../analysis/analyze'
import { saveGames, type AnalyzedGame } from '../data/games'

const GAME_COUNT = 5

type Phase = 'idle' | 'fetching' | 'analyzing' | 'error'

export function Import() {
  const { s, set, t } = useSettings()
  const navigate = useNavigate()
  const [pseudo, setPseudo] = useState(s.pseudo)
  const [phase, setPhase] = useState<Phase>('idle')
  const [progress, setProgress] = useState({ game: 1, total: 0, ply: '' })
  const engineRef = useRef<StockfishEngine | null>(null)

  useEffect(() => () => engineRef.current?.terminate(), [])

  const busy = phase === 'fetching' || phase === 'analyzing'

  const start = async (e: React.FormEvent) => {
    e.preventDefault()
    const name = pseudo.trim()
    if (!name || busy) return
    set({ pseudo: name })
    setPhase('fetching')
    try {
      const games = await fetchRecentGames(name, GAME_COUNT)
      if (games.length === 0) throw new Error('no games found')
      setPhase('analyzing')
      setProgress({ game: 1, total: games.length, ply: '' })
      const engine = new StockfishEngine()
      engineRef.current = engine
      await engine.init()
      const analyzed: AnalyzedGame[] = []
      for (let i = 0; i < games.length; i++) {
        const game = games[i]
        const myColor = game.white.username.toLowerCase() === name.toLowerCase() ? 'white' : 'black'
        const res = await analyzeGame(engine, game, myColor, (ply, plyCount) => {
          setProgress({ game: i + 1, total: games.length, ply: `${Math.min(ply + 1, plyCount)}/${plyCount}` })
        })
        analyzed.push(res)
        setProgress({ game: i + 1, total: games.length, ply: '' })
      }
      engine.terminate()
      engineRef.current = null
      saveGames(analyzed)
      navigate('/bilan')
    } catch {
      engineRef.current?.terminate()
      engineRef.current = null
      setPhase('error')
    }
  }

  const pct = progress.total > 0 ? Math.round((progress.game / progress.total) * 100) : 0

  return (
    <main className="page" style={{ maxWidth: 800 }}>
      <h1 style={{ fontSize: 36 }}>{t('import.title')}</h1>
      <p className="muted">{t('import.sub')}</p>

      {busy ? (
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h2 style={{ fontSize: 18, margin: 0 }}>
            {phase === 'fetching' ? t('import.fetching') : t('import.analyzing')}
          </h2>
          {phase === 'analyzing' && (
            <>
              <div style={{ height: 8, background: 'var(--raised)', borderRadius: 99, overflow: 'hidden' }}>
                <div
                  style={{
                    height: '100%',
                    width: `${pct}%`,
                    background: 'var(--accent)',
                    borderRadius: 99,
                    transition: 'width .3s',
                  }}
                />
              </div>
              <p className="muted" style={{ margin: 0, fontSize: 14 }}>
                {t('import.game').replace('{n}', String(progress.game)).replace('{total}', String(progress.total))}
                {progress.ply ? ` — ${progress.ply}` : ''}
              </p>
            </>
          )}
        </section>
      ) : (
        <form onSubmit={start} className="row" style={{ gap: 12 }}>
          <input
            type="text"
            id="pseudo"
            value={pseudo}
            onChange={(e) => setPseudo(e.target.value)}
            placeholder={t('home.pseudo')}
            aria-label={t('home.pseudo')}
            style={{ flex: '1 1 260px', maxWidth: 360 }}
          />
          <button className="btn" type="submit">
            {t('import.start')}
          </button>
        </form>
      )}

      {phase === 'error' && <p style={{ color: 'var(--bad)', margin: 0 }}>{t('import.error')}</p>}
      <p className="muted" style={{ fontSize: 14 }}>{t('import.count')}</p>
    </main>
  )
}
