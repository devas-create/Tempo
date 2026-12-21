import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useSettings } from '../SettingsProvider'
import { fetchRecentGames } from '../chess/chesscom'
import { StockfishEngine } from '../engine/stockfish'
import { analyzeGame } from '../analysis/analyze'
import { saveGamesAndWait, type AnalyzedGame } from '../data/games'
import type { MsgKey } from '../i18n'

type Phase = 'idle' | 'fetching' | 'analyzing' | 'error'

export function Import() {
  const { s, set, t } = useSettings()
  const navigate = useNavigate()
  const [pseudo, setPseudo] = useState(s.pseudo)
  const [count, setCount] = useState(5)
  const [done, setDone] = useState<AnalyzedGame[]>([])
  const [phase, setPhase] = useState<Phase>('idle')
  const [progress, setProgress] = useState({ game: 1, total: 0, ply: '' })
  const engineRef = useRef<StockfishEngine | null>(null)
  const cancelledRef = useRef(false)

  useEffect(() => {
    cancelledRef.current = false
    return () => {
      cancelledRef.current = true
      engineRef.current?.terminate()
      engineRef.current = null
    }
  }, [])

  const busy = phase === 'fetching' || phase === 'analyzing'

  const start = async (e: React.FormEvent) => {
    e.preventDefault()
    const name = pseudo.trim()
    if (!name || busy) return
    set({ pseudo: name })
    setDone([])
    setPhase('fetching')
    try {
      // Le bilan de référence de Tempo est basé sur les parties rapides.
      const games = await fetchRecentGames(name, count, 'rapid')
      // La requête réseau n'est pas annulable : ne jamais démarrer Stockfish après démontage.
      if (cancelledRef.current) return
      if (games.length === 0) throw new Error('no rapid games found')
      setPhase('analyzing')
      setProgress({ game: 1, total: games.length, ply: '' })
      const engine = new StockfishEngine()
      engineRef.current = engine
      await engine.init()
      if (cancelledRef.current) return
      const analyzed: AnalyzedGame[] = []
      for (let i = 0; i < games.length; i++) {
        const game = games[i]
        const myColor = game.white.username.toLowerCase() === name.toLowerCase() ? 'white' : 'black'
        const res = await analyzeGame(engine, game, myColor, (ply, plyCount) => {
          if (cancelledRef.current) return
          setProgress({ game: i + 1, total: games.length, ply: `${Math.min(ply + 1, plyCount)}/${plyCount}` })
        })
        if (cancelledRef.current) return
        analyzed.push(res)
        setDone([...analyzed])
        setProgress({ game: i + 1, total: games.length, ply: '' })
      }
      if (cancelledRef.current) return
      engine.terminate()
      engineRef.current = null
      await saveGamesAndWait(analyzed)
      if (cancelledRef.current) return
      navigate('/bilan')
    } catch {
      engineRef.current?.terminate()
      engineRef.current = null
      if (cancelledRef.current) return
      setPhase('error')
    }
  }

  const pct = progress.total > 0 ? Math.round((progress.game / progress.total) * 100) : 0

  return (
    <main className="page" style={{ maxWidth: 800 }}>
      <h1 style={{ fontSize: 36 }}>{t('import.title')}</h1>
      <p className="muted">{t('import.sub')}</p>

      {busy ? (
        <>
          <section className="card" style={{ padding: '8px 28px', display: 'flex', flexDirection: 'column' }}>
            <Step state="done" title={t('import.s1')} sub={t('import.s1done')} />
            <Step
              state={phase === 'analyzing' ? 'active' : 'todo'}
              title={t('import.s2')}
              sub={phase === 'analyzing' ? t('import.game').replace('{n}', String(progress.game)).replace('{total}', String(progress.total)) + (progress.ply ? ' · ' + t('import.ply').replace('{ply}', progress.ply) : '') : ''}
              bar={phase === 'analyzing' ? pct : undefined}
            />
            <Step state="todo" title={t('import.s3')} sub={t('import.s3sub')} />
          </section>
          {done.length > 0 && (
            <section className="card" style={{ padding: '16px 24px' }}>
              {done.map((g) => (
                <div key={g.id} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 100px', gap: 12, padding: '8px 0', borderTop: '1px solid var(--line)' }}>
                  <b>{g.opponent}</b>
                  <span style={{ fontWeight: 600, color: g.result === 'win' ? 'var(--good)' : g.result === 'loss' ? 'var(--bad)' : 'var(--muted)' }}>{t(('bilan.' + g.result) as MsgKey)}</span>
                </div>
              ))}
            </section>
          )}
          <p className="muted" style={{ margin: 0, fontSize: 15 }}>{t('import.tip')}</p>
        </>
      ) : (
        <form onSubmit={start} className="row" style={{ gap: 12 }}>
          <input type="text" id="pseudo" value={pseudo} onChange={(e) => setPseudo(e.target.value)}
            placeholder={t('home.pseudo')} aria-label={t('home.pseudo')} style={{ flex: '1 1 260px', maxWidth: 360 }} />
          <span className="seg" role="group" aria-label={t('import.countLabel')}>
            {[5, 10, 20].map((n) => (
              <button type="button" key={n} aria-pressed={count === n} onClick={() => setCount(n)} style={{ padding: '12px 14px' }}>{n}</button>
            ))}
          </span>
          <button className="btn" type="submit">{t('import.start')}</button>
        </form>
      )}

      {phase === 'error' && <p style={{ color: 'var(--bad)', margin: 0 }}>{t('import.error')}</p>}
      {!busy && <p className="muted" style={{ fontSize: 14 }}>{t('import.count').replace('{n}', String(count))}</p>}
    </main>
  )
}

function Step({ state, title, sub, bar }: { state: 'done' | 'active' | 'todo'; title: string; sub: string; bar?: number }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '20px 0', borderTop: '1px solid var(--line)' }} className="import-step">
      <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
        {state === 'done' ? (
          <span aria-hidden="true" style={{ width: 30, height: 30, borderRadius: '50%', background: 'var(--accent)', color: 'var(--accent-ink)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: 'none', fontWeight: 700 }}>✓</span>
        ) : state === 'active' ? (
          <span aria-hidden="true" className="spinner" />
        ) : (
          <span aria-hidden="true" style={{ width: 30, height: 30, borderRadius: '50%', border: '2px solid var(--line)', flex: 'none' }} />
        )}
        <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          <span style={{ font: "600 16px 'Space Grotesk', sans-serif", color: state === 'todo' ? 'var(--muted)' : undefined }}>{title}</span>
          <span className="muted" style={{ fontSize: 14 }}>{sub}</span>
        </div>
      </div>
      {bar !== undefined && (
        <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={bar} style={{ marginLeft: 46, height: 8, borderRadius: 99, background: 'var(--raised)', overflow: 'hidden' }}>
          <div style={{ width: `${bar}%`, height: '100%', background: 'var(--accent)', borderRadius: 99, transition: 'width .3s' }} />
        </div>
      )}
    </div>
  )
}
