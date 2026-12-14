import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Chess } from 'chess.js'
import { useSettings } from '../SettingsProvider'
import { loadGames } from '../data/games'
import { Board, type Arrow } from '../components/Board'

interface Exercise {
  fen: string
  best: string
  bestUci: string
  played: string
  playedUci: string
  third?: string
  opponent: string
  loss: number
}

function build(): Exercise[] {
  const out: Exercise[] = []
  for (const g of loadGames()) {
    for (const e of g.errors) {
      if (!e.fen || !e.bestSan || !e.bestUci || !e.playedUci || e.category === 'inaccuracy') continue
      const legal = new Chess(e.fen).moves()
      const rest = legal.filter((m) => m !== e.bestSan && m !== e.san)
      out.push({
        fen: e.fen, best: e.bestSan, bestUci: e.bestUci, played: e.san, playedUci: e.playedUci,
        third: rest.length ? rest[(e.ply * 7 + e.lossCp) % rest.length] : undefined,
        opponent: g.opponent,
        loss: e.lossCp,
      })
    }
  }
  return out.sort((a, b) => b.loss - a.loss).slice(0, 5)
}

export function Exercices() {
  const { t } = useSettings()
  const items = useMemo(build, [])
  const [i, setI] = useState(0)
  const [picked, setPicked] = useState<string | null>(null)
  const [hint, setHint] = useState(false)
  const [score, setScore] = useState(0)

  if (items.length === 0) {
    return (
      <main className="page">
        <h1 style={{ fontSize: 36 }}>{t('nav.train')}</h1>
        <div className="empty">
          <p className="muted" style={{ margin: 0 }}>{t('x.empty')}</p>
          <Link className="btn" to="/import">{t('import.start')}</Link>
        </div>
      </main>
    )
  }
  if (i >= items.length) {
    return (
      <main className="page">
        <h1 style={{ fontSize: 36 }}>{t('x.done')}</h1>
        <p className="muted">{t('x.score').replace('{n}', String(score)).replace('{total}', String(items.length))}</p>
        <div className="row" style={{ gap: 12 }}>
          <button className="btn" onClick={() => { setI(0); setPicked(null); setHint(false); setScore(0) }}>{t('x.again')}</button>
          <Link className="btn ghost" to="/bilan">{t('x.quit')}</Link>
        </div>
      </main>
    )
  }

  const ex = items[i]
  const options = [ex.best, ex.played, ...(ex.third ? [ex.third] : [])]
    .map((m) => ({ m, k: (m.split('').reduce((a, c) => a + c.charCodeAt(0), i) * 31) % 97 }))
    .sort((a, b) => a.k - b.k)
    .map((o) => o.m)
  const flip = ex.fen.split(' ')[1] === 'b'
  const arrows: Arrow[] = picked ? [{ from: ex.bestUci.slice(0, 2), to: ex.bestUci.slice(2, 4), color: 'var(--good)' }] : []
  if (picked && picked !== ex.best && picked === ex.played) arrows.push({ from: ex.playedUci.slice(0, 2), to: ex.playedUci.slice(2, 4), color: 'var(--bad)' })
  const good = picked === ex.best

  const choose = (m: string) => {
    if (picked) return
    setPicked(m)
    if (m === ex.best) setScore((x) => x + 1)
  }
  const next = () => { setI(i + 1); setPicked(null); setHint(false) }

  return (
    <main className="page">
      <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="chart-head">
          <h1 style={{ fontSize: 30 }}>{t('x.n').replace('{n}', String(i + 1)).replace('{total}', String(items.length))}</h1>
          <Link className="crumb" to="/bilan">{t('x.quit')}</Link>
        </div>
        <div role="progressbar" aria-label={t('nav.train')} aria-valuemin={0} aria-valuemax={items.length} aria-valuenow={i} style={{ height: 8, borderRadius: 99, background: 'var(--raised)', overflow: 'hidden' }}>
          <div style={{ width: `${(i / items.length) * 100}%`, height: '100%', background: 'var(--accent)', borderRadius: 99 }} />
        </div>
      </section>
      <section className="row" style={{ gap: 28, alignItems: 'flex-start' }}>
        <div className="card board-card">
          <Board fen={ex.fen} flip={flip} highlight={hint && !picked ? [ex.bestUci.slice(0, 2)] : []} arrows={arrows} />
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8, padding: '0 4px 2px', fontSize: 14 }}>
            <span style={{ fontWeight: 600 }}>{t(flip ? 'x.blackToMove' : 'x.whiteToMove')}</span>
            <span className="muted">{t('x.from').replace('{opp}', ex.opponent)}</span>
          </div>
        </div>
        <div className="side-col">
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h2 style={{ fontSize: 20 }}>{t('x.q')}</h2>
            {options.map((m) => {
              const isBest = m === ex.best
              const show = picked !== null && (m === picked || isBest)
              const c = isBest ? 'var(--good)' : 'var(--bad)'
              return (
                <button key={m} className="option" disabled={picked !== null} onClick={() => choose(m)}
                  style={{ borderColor: show ? c : undefined, background: show ? `color-mix(in srgb, ${c} 14%, transparent)` : undefined }}>
                  <b className="mono" style={{ fontSize: 18 }}>{m}</b>
                  {show && <span style={{ color: c, fontWeight: 600, fontSize: 14 }}>{isBest ? t('x.bestTag') : t('x.badTag')}</span>}
                </button>
              )
            })}
            {!picked && (
              <button className="btn ghost" onClick={() => setHint(true)} style={{ alignSelf: 'flex-start' }}>{t('x.hint')}</button>
            )}
            {hint && !picked && <p className="muted" style={{ margin: 0 }}>{t('x.hintText')}</p>}
          </div>
          {picked && (
            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12, borderColor: good ? 'var(--good)' : 'var(--bad)' }}>
              <h2 style={{ fontSize: 20, color: good ? 'var(--good)' : 'var(--bad)' }}>{good ? t('x.good') : t('x.bad')}</h2>
              <p style={{ margin: 0 }}>
                {good ? t('x.goodText') : t('x.badText').replace('{best}', ex.best)}
                {picked === ex.played ? ' ' + t('x.sameMistake') : ''}
              </p>
              <button className="btn block" onClick={next}>{i + 1 >= items.length ? t('x.finish') : t('x.next')}</button>
            </div>
          )}
        </div>
      </section>
    </main>
  )
}
