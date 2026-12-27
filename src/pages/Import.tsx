import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useSettings } from '../SettingsProvider'
import { fetchHistory, fetchRecentGames, type TimeClass } from '../chess/chesscom'
import { StockfishEngine } from '../engine/stockfish'
import { analyzeGame, reusableAnalysis } from '../analysis/analyze'
import { loadGames, saveGamesAndWait, type AnalyzedGame } from '../data/games'
import type { MsgKey } from '../i18n'

type Phase = 'idle' | 'fetching' | 'analyzing' | 'error'
type AnalysisFailure = { opponent: string; reason: string }

export function Import() {
  const { s, set, t } = useSettings()
  const navigate = useNavigate()
  const [pseudo, setPseudo] = useState(s.pseudo)
  const [count, setCount] = useState(5)
  const [cadence, setCadence] = useState<TimeClass>('rapid')
  const [done, setDone] = useState<AnalyzedGame[]>([])
  const [phase, setPhase] = useState<Phase>('idle')
  const [progress, setProgress] = useState({ game: 1, total: 0, ply: 0, plyCount: 0 })
  const [failures, setFailures] = useState<AnalysisFailure[]>([])
  const [fatalError, setFatalError] = useState('')
  const [missing, setMissing] = useState<string[]>([])
  const [history, setHistory] = useState<{ done: number; total: number; counts?: Record<string, number> } | null>(null)
  const [historyError, setHistoryError] = useState(false)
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

  const syncing = history !== null && !history.counts
  const busy = phase === 'fetching' || phase === 'analyzing' || syncing

  const syncHistory = async () => {
    const name = pseudo.trim()
    if (!name || busy) return
    set({ pseudo: name })
    setMissing([])
    setHistoryError(false)
    setHistory({ done: 0, total: 0 })
    try {
      const result = await fetchHistory(name, {
        onProgress: (done, total) => { if (!cancelledRef.current) setHistory({ done, total }) },
      })
      if (cancelledRef.current) return
      const counts: Record<string, number> = {}
      for (const game of result.games) counts[game.time_class] = (counts[game.time_class] ?? 0) + 1
      setMissing(result.missing)
      setHistory({ done: 1, total: 1, counts })
    } catch {
      if (cancelledRef.current) return
      setHistory(null)
      setHistoryError(true)
    }
  }

  const start = async (e: React.FormEvent) => {
    e.preventDefault()
    const name = pseudo.trim()
    if (!name || busy) return
    set({ pseudo: name })
    setDone([])
    setFailures([])
    setFatalError('')
    setHistory(null)
    setHistoryError(false)
    setMissing([])
    setPhase('fetching')
    try {
      // Le bilan de référence de Tempo est basé sur les parties rapides.
      let gaps: string[] = []
      const games = await fetchRecentGames(name, count, cadence, { onMissing: (months) => { gaps = months } })
      // La requête réseau n'est pas annulable : ne jamais démarrer Stockfish après démontage.
      if (cancelledRef.current) return
      setMissing(gaps)
      if (games.length === 0) throw new Error(`no ${cadence} games found`)
      setPhase('analyzing')
      setProgress({ game: 1, total: games.length, ply: 0, plyCount: 0 })
      let engine = new StockfishEngine()
      engineRef.current = engine
      await engine.init()
      if (cancelledRef.current) return
      const analyzed: AnalyzedGame[] = []
      const failed: AnalysisFailure[] = []
      const stored = loadGames()
      for (let i = 0; i < games.length; i++) {
        const game = games[i]
        const opponent = game.white.username.toLowerCase() === name.toLowerCase()
          ? game.black.username
          : game.white.username
        const myColor = game.white.username.toLowerCase() === name.toLowerCase() ? 'white' : 'black'
        setProgress({ game: i + 1, total: games.length, ply: 0, plyCount: 0 })
        const known = reusableAnalysis(stored, game.url)
        if (known) {
          analyzed.push(known)
          setDone([...analyzed])
          setProgress({ game: i + 1, total: games.length, ply: 1, plyCount: 1 })
          continue
        }
        try {
          const res = await analyzeGame(engine, game, myColor, (ply, plyCount) => {
            if (cancelledRef.current) return
            setProgress({ game: i + 1, total: games.length, ply, plyCount })
          })
          if (cancelledRef.current) return
          analyzed.push(res)
          setDone([...analyzed])
          // Chaque partie réussie est durable immédiatement : une erreur ultérieure ne fait rien perdre.
          await saveGamesAndWait([res])
          if (cancelledRef.current) return
        } catch (error) {
          if (cancelledRef.current) return
          const reason = error instanceof Error ? error.message : String(error)
          failed.push({ opponent, reason })
          setFailures([...failed])
          // Un PGN invalide ou un moteur bloqué ne doit pas empêcher les parties suivantes.
          engine.terminate()
          engineRef.current = null
          if (i < games.length - 1) {
            engine = new StockfishEngine()
            engineRef.current = engine
            await engine.init()
            if (cancelledRef.current) return
          }
        }
        setProgress({ game: i + 1, total: games.length, ply: 1, plyCount: 1 })
      }
      if (cancelledRef.current) return
      engine.terminate()
      engineRef.current = null
      if (analyzed.length > 0) await saveGamesAndWait(analyzed)
      if (cancelledRef.current) return
      setFailures(failed)
      // Avec des mois manquants, on reste ici pour le dire avant d'ouvrir le bilan.
      if (failed.length > 0) setPhase('error')
      else if (gaps.length > 0) setPhase('idle')
      else navigate('/bilan')
    } catch (error) {
      engineRef.current?.terminate()
      engineRef.current = null
      if (cancelledRef.current) return
      setFatalError(error instanceof Error ? error.message : String(error))
      setPhase('error')
    }
  }

  const gameProgress = progress.plyCount > 0 ? Math.min(progress.ply / progress.plyCount, 1) : 0
  const pct = progress.total > 0 ? Math.round(((progress.game - 1 + gameProgress) / progress.total) * 100) : 0

  return (
    <main className="page" style={{ maxWidth: 800 }}>
      <h1 style={{ fontSize: 36 }}>{t('import.title')}</h1>
      <p className="muted">{t('import.sub')}</p>

      {busy && !syncing ? (
        <>
          <section className="card" style={{ padding: '8px 28px', display: 'flex', flexDirection: 'column' }}>
            <Step state="done" title={t('import.s1')} sub={t('import.s1done')} />
            <Step
              state={phase === 'analyzing' ? 'active' : 'todo'}
              title={t('import.s2')}
              sub={phase === 'analyzing' ? t('import.game').replace('{n}', String(progress.game)).replace('{total}', String(progress.total)) + (progress.plyCount > 0 ? ' · ' + t('import.ply').replace('{ply}', `${Math.min(progress.ply + 1, progress.plyCount + 1)}/${progress.plyCount + 1}`) : '') : ''}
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
          <span className="seg" role="group" aria-label={t('import.cadence')}>
            {(['rapid', 'blitz', 'bullet'] as TimeClass[]).map((tc) => (
              <button type="button" key={tc} aria-pressed={cadence === tc} onClick={() => setCadence(tc)} style={{ padding: '12px 14px' }}>
                {t(`rating.${tc}` as MsgKey)}
              </button>
            ))}
          </span>
          <span className="seg" role="group" aria-label={t('import.countLabel')}>
            {[5, 10, 20, 50].map((n) => (
              <button type="button" key={n} aria-pressed={count === n} onClick={() => setCount(n)} style={{ padding: '12px 14px' }}>{n}</button>
            ))}
          </span>
          <button className="btn" type="submit" disabled={syncing}>{t('import.start')}</button>
          <button className="btn ghost" type="button" disabled={syncing} onClick={syncHistory}>{t('import.history')}</button>
        </form>
      )}

      {history && (
        <p role="status" className="muted">
          {history.counts
            ? t('import.historyDone').replace('{n}', String(Object.values(history.counts).reduce((a, b) => a + b, 0)))
              + Object.entries(history.counts).map(([tc, n]) => ` · ${tc} ${n}`).join('')
            : t('import.historyBusy').replace('{n}', String(history.done)).replace('{total}', String(history.total || '…'))}
        </p>
      )}
      {history?.counts && <Link to="/stats" className="btn">{t('import.viewStats')}</Link>}
      {historyError && <p style={{ color: 'var(--bad)' }}>{t('import.historyError')}</p>}
      {missing.length > 0 && (
        <p role="alert" style={{ color: 'var(--bad)', overflowWrap: 'anywhere' }}>
          {t('import.missing').replace('{n}', String(missing.length))} {missing.join(', ')}
        </p>
      )}

      {phase === 'error' && (
        <section className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <p style={{ color: 'var(--bad)', margin: 0 }}>{failures.length > 0 ? t('import.partial').replace('{n}', String(failures.length)) : t('import.error')}</p>
          {fatalError && <p className="muted" style={{ margin: 0, overflowWrap: 'anywhere' }}>{fatalError}</p>}
          {failures.map((failure, index) => (
            <div key={index} style={{ borderTop: '1px solid var(--line)', paddingTop: 8 }}>
              <b>{failure.opponent}</b>
              <p className="muted" style={{ margin: '4px 0 0', fontSize: 13, overflowWrap: 'anywhere' }}>{failure.reason}</p>
            </div>
          ))}
          {done.length > 0 && <button className="btn" type="button" onClick={() => navigate('/bilan')}>{t('import.viewReport')}</button>}
        </section>
      )}
      {!busy && done.length > 0 && failures.length === 0 && (
        <section className="card" style={{ padding: '16px 24px' }}>
          <p style={{ margin: 0 }}>{t('import.saved').replace('{n}', String(done.length))}</p>
          <button className="btn" type="button" onClick={() => navigate('/bilan')}>{t('import.viewReport')}</button>
        </section>
      )}
      {!busy && <p className="muted" style={{ fontSize: 14 }}>{t('import.count').replace('{n}', String(count)).replace('{cadence}', t(`rating.${cadence}` as MsgKey).toLowerCase())}</p>}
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
