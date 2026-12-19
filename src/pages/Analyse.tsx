import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useSettings } from '../SettingsProvider'
import { findGame, type MoveError } from '../data/games'
import { winPercent } from '../analysis/metrics'
import { Chess } from 'chess.js'
import { Board, type Arrow } from '../components/Board'
import { liveEval, formatEval, whiteWinPct, type LiveEval } from '../engine/shared'
import { coachLine } from '../coach'
import { findConcept } from '../data/concepts'
import { moveAccuracy } from '../analysis/metrics'
import type { MsgKey } from '../i18n'

const CAT_COLOR = { blunder: 'var(--bad)', mistake: 'var(--warn)', inaccuracy: 'var(--muted)' } as const
const CAT_KEY = { blunder: 'a.blunder', mistake: 'a.mistake', inaccuracy: 'a.inaccuracy' } as const
const CONCEPT_FOR: Record<string, string> = { blunder: 'hanging', mistake: 'threat', inaccuracy: 'threat' }

const moveLabel = (ply: number, san: string) => `${Math.floor(ply / 2) + 1}${ply % 2 ? '...' : '.'} ${san}`

function pvToSan(fen: string, pv?: string[]): string {
  if (!pv?.length) return ''
  try {
    const chess = new Chess(fen)
    const sans: string[] = []
    for (const uci of pv) {
      const move = chess.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci[4] || undefined,
      })
      if (!move) break
      sans.push(move.san)
    }
    return sans.join(' ')
  } catch {
    return ''
  }
}

export function Analyse() {
  const { id } = useParams()
  const { s, t } = useSettings()
  const game = useMemo(() => (id ? findGame(id) : undefined), [id])
  const fens = game?.allFens
  const cps = game?.allCp
  const mine = (cp: number) => (game?.color === 'white' ? cp : -cp)

  const moments = useMemo(
    () => (game ? game.errors.filter((e) => e.fen).slice().sort((a, b) => b.lossCp - a.lossCp).slice(0, 3) : []),
    [game],
  )
  const [pos, setPos] = useState(moments[0]?.ply ?? 0)
  useEffect(() => setPos(moments[0]?.ply ?? 0), [moments])
  const last = (fens?.length ?? 1) - 1

  // Navigation au doigt : glisser sur les cartes change de moment (l'échiquier garde son drag).
  const swipeStart = useRef<{ x: number; y: number } | null>(null)
  const onSwipeStart = (e: React.TouchEvent) => {
    const touch = e.touches[0]
    swipeStart.current = { x: touch.clientX, y: touch.clientY }
  }
  const onSwipeEnd = (e: React.TouchEvent) => {
    const start = swipeStart.current
    swipeStart.current = null
    if (!start || moments.length < 2) return
    const touch = e.changedTouches[0]
    const dx = touch.clientX - start.x
    const dy = touch.clientY - start.y
    if (Math.abs(dx) < 56 || Math.abs(dx) < 1.6 * Math.abs(dy)) return
    if (dx < 0) setPos((p) => Math.min(last, p + 1))
    else setPos((p) => Math.max(0, p - 1))
  }

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') setPos((p) => Math.max(0, p - 1))
      if (e.key === 'ArrowRight') setPos((p) => Math.min(last, p + 1))
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [last])

  // Analyse libre : on peut jouer ses propres coups depuis la position affichée.
  const [branch, setBranch] = useState<{ fen: string; sans: string[] } | null>(null)
  const [live, setLive] = useState<LiveEval | null>(null)
  const [deepLive, setDeepLive] = useState<LiveEval | null>(null)
  const [deepBusy, setDeepBusy] = useState(false)
  const [deepError, setDeepError] = useState(false)
  const deepRequestId = useRef(0)
  const [showBest, setShowBest] = useState(false)
  const shownFen = branch ? branch.fen : fens?.[pos]
  useEffect(() => {
    setBranch(null)
    setDeepLive(null)
    setDeepBusy(false)
    setDeepError(false)
    deepRequestId.current += 1
  }, [pos, game])
  useEffect(() => {
    if (!shownFen) return
    let alive = true
    setLive(null)
    liveEval(shownFen).then((v) => alive && setLive(v)).catch(() => undefined)
    return () => { alive = false }
  }, [shownFen])
  const playMove = (from: string, to: string, promotion: string | undefined) => {
    if (!shownFen) return false
    try {
      const c = new Chess(shownFen)
      const m = c.move({ from, to, promotion })
      setBranch({ fen: c.fen(), sans: [...(branch?.sans ?? []), m.san] })
      setShowBest(false)
      return true
    } catch {
      return false
    }
  }

  if (!game || !fens || !cps) {
    return (
      <main className="page">
        <Link className="crumb" to="/parties">{t('a.back')}</Link>
        <p className="muted">{game ? t('a.old') : t('a.missing')}</p>
        <div><Link className="btn" to="/import">{t('import.start')}</Link></div>
      </main>
    )
  }

  const flip = game.color === 'black'
  const myWin = cps.map((c) => winPercent(mine(c)))
  const isMyMove = (ply: number) => (game.allFens && game.allFens[ply] ? game.allFens[ply].split(' ')[1] : game.color === 'white' ? 'w' : 'b') === (game.color === 'white' ? 'w' : 'b')
  const sideAcc = (mineSide: boolean) => {
    const accs: number[] = []
    for (let p = 0; p < myWin.length - 1; p++) {
      if (isMyMove(p) === mineSide) accs.push(moveAccuracy(myWin[p], myWin[p + 1]))
    }
    return accs.length ? Math.round(accs.reduce((a, b) => a + b, 0) / accs.length) : null
  }
  const myAcc = sideAcc(true)
  const oppAcc = sideAcc(false)
  const cur = moments.find((m) => m.ply === pos)
  const reviewMove = game.allMoves?.find((move) => move.ply === pos)
  const arrows: Arrow[] = []
  const hl: string[] = []
  const recommendedUci = deepLive?.bestUci ?? reviewMove?.bestUci ?? cur?.bestUci
  const actualUci = reviewMove?.playedUci ?? cur?.playedUci
  if (recommendedUci) arrows.push({ from: recommendedUci.slice(0, 2), to: recommendedUci.slice(2, 4), color: 'good' })
  if (actualUci && actualUci !== recommendedUci) {
    arrows.push({ from: actualUci.slice(0, 2), to: actualUci.slice(2, 4), color: 'warn' })
    hl.push(actualUci.slice(0, 2))
  }
  const lossPct = (m: MoveError) => {
    const before = winPercent(mine(cps[m.ply]))
    const after = winPercent(mine(cps[m.ply + 1]))
    return Math.max(0, Math.round(before - after))
  }
  const whiteShare = live ? whiteWinPct(live.mate !== null ? (live.mate > 0 ? 10000 : -10000) : live.whiteCp) : winPercent(cps[pos])
  const turnIsMe = (shownFen ?? fens[pos]).split(' ')[1] === (game.color === 'white' ? 'w' : 'b')

  // Faire jouer à l'échiquier le meilleur coup trouvé dans la position de l'erreur.
  // La position devient une variante libre : l'utilisateur peut ensuite jouer la suite.
  const deepenPosition = async () => {
    const fen = fens[pos]
    if (!fen || deepBusy) return
    const requestId = ++deepRequestId.current
    setDeepBusy(true)
    setDeepError(false)
    try {
      const result = await liveEval(fen, 18)
      if (deepRequestId.current === requestId) setDeepLive(result)
    } catch {
      if (deepRequestId.current === requestId) setDeepError(true)
    } finally {
      if (deepRequestId.current === requestId) setDeepBusy(false)
    }
  }

  const playBestMove = () => {
    if (!recommendedUci || !fens[pos]) return
    try {
      const c = new Chess(fens[pos])
      const uci = recommendedUci
      const move = c.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci[4] || undefined,
      })
      if (!move) return
      setBranch({ fen: c.fen(), sans: [move.san] })
      setShowBest(false)
    } catch {
      // Une variante invalide ne doit pas bloquer la consultation de la partie.
    }
  }

  // courbe de chances de gain
  const W = 1000
  const H = 220
  const x = (i: number) => (last ? (i / last) * W : 0)
  const y = (v: number) => H - (v / 100) * H
  const line = myWin.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ')

  return (
    <main className="page">
      <Link className="crumb" to="/parties">{t('a.back')}</Link>
      <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <h1 style={{ fontSize: 34, lineHeight: 1.1 }}>
          {t('a.vs')} {game.opponent}
        </h1>
        <p className="muted" style={{ margin: 0 }}>
          {t(game.color === 'white' ? 'a.white' : 'a.black')} · {t(('bilan.' + game.result) as MsgKey)} · {new Date(game.date).toLocaleDateString(s.lang)}
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <span className="chip">
            {t('a.acc.me')} <b className="mono">{myAcc !== null ? `${myAcc} %` : '—'}</b>
          </span>
          <span className="chip">
            {t('a.acc.opp')} <b className="mono">{oppAcc !== null ? `${oppAcc} %` : '—'}</b>
          </span>
        </div>
      </section>

      <section className="row" style={{ gap: 28, alignItems: 'flex-start' }}>
        <div className="card board-card">
          <div style={{ display: 'flex', gap: 12 }}>
            <div className="evalbar" role="img" aria-label={`${Math.round(whiteShare)} %`}>
              <div style={{ height: `${whiteShare}%`, background: 'var(--pw)' }} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <Board fen={shownFen ?? fens[pos]} flip={flip} highlight={branch ? [] : hl} arrows={branch ? (showBest && live?.bestUci ? [{ from: live.bestUci.slice(0, 2), to: live.bestUci.slice(2, 4), color: 'good' }] : []) : arrows} onMove={playMove} />
            </div>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '0 4px 2px', fontSize: 14 }}>
            <span className="muted">
              {branch ? t('a.free') : pos === 0 ? t('a.start') : moveLabel(pos - 1, game.allSans?.[pos - 1] ?? '')} · {turnIsMe ? t('a.yourTurn') : t('a.oppTurn')}
            </span>
            <span className="tabrow">
              <button className="btn ghost" style={{ padding: '6px 14px' }} onClick={() => setPos(Math.max(0, pos - 1))} aria-label={t('a.prev')}>←</button>
              <button className="btn ghost" style={{ padding: '6px 14px' }} onClick={() => setPos(Math.min(last, pos + 1))} aria-label={t('a.next')}>→</button>
            </span>
          </div>
        </div>

        <div className="side-col">
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="chart-head">
              <h2 style={{ fontSize: 20 }}>{t('a.free')}</h2>
              <b className="mono" style={{ fontSize: 22 }}>{live ? formatEval(live) : '…'}</b>
            </div>
            <p className="muted" style={{ margin: 0, fontSize: 14 }}>{branch ? t('a.continueHint') : t('a.freeHint')}</p>
            <div className="tabrow">
              {!branch && recommendedUci && (
                <button className="btn" style={{ padding: '8px 14px', fontSize: 14 }} onClick={playBestMove}>
                  {t('a.playBest')}
                </button>
              )}
              {branch && (
                <button className="btn ghost" style={{ padding: '8px 14px', fontSize: 14 }} onClick={() => setShowBest((v) => !v)} disabled={!live?.bestUci}>
                  {t('a.showBest')}
                </button>
              )}
              {branch && <button className="btn ghost" style={{ padding: '8px 14px', fontSize: 14 }} onClick={() => setBranch(null)}>{t('a.backToGame')}</button>}
            </div>
          </div>

          <div className="card swipe-zone" style={{ display: 'flex', flexDirection: 'column', gap: 12 }} onTouchStart={onSwipeStart} onTouchEnd={onSwipeEnd}>
            <div className="chart-head">
              <h2 style={{ fontSize: 20 }}>{t('a.moments')}</h2>
              {moments.length > 1 && <span className="swipe-hint muted" style={{ fontSize: 12 }}>{t('a.swipe')}</span>}
            </div>
            {moments.length === 0 && <p className="muted" style={{ margin: 0 }}>{t('a.noMoments')}</p>}
            {moments.map((m) => (
              <button key={m.ply} className="moment" aria-pressed={m.ply === pos} onClick={() => setPos(m.ply)}>
                <span className="badge" style={{ background: CAT_COLOR[m.category] }}>{t(CAT_KEY[m.category])}</span>
                <b className="mono">{moveLabel(m.ply, m.san)}</b>
                <span className="muted" style={{ marginLeft: 'auto' }}>−{lossPct(m)} %</span>
              </button>
            ))}
          </div>

          {reviewMove && (
            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="chart-head">
                <h2 style={{ fontSize: 20 }}>{t('a.moveReview')}</h2>
                <span className="muted" style={{ fontSize: 13 }}>{moveLabel(reviewMove.ply, reviewMove.san)}</span>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, fontSize: 14 }}>
                <span>{t('a.played')} <b className="mono">{reviewMove.san}</b></span>
                {reviewMove.bestSan && <span>{t('a.best')} <b className="mono">{reviewMove.bestSan}</b></span>}
              </div>
              {(reviewMove.playedFacts?.length ?? 0) > 0 && (
                <p style={{ margin: 0, fontSize: 13 }}>
                  <b>{t('a.playedFacts')}</b> {reviewMove.playedFacts?.map((fact) => t((`a.fact.${fact}`) as MsgKey)).join(' · ')}
                </p>
              )}
              {(reviewMove.bestFacts?.length ?? 0) > 0 && (
                <p style={{ margin: 0, fontSize: 13 }}>
                  <b>{t('a.bestFacts')}</b> {reviewMove.bestFacts?.map((fact) => t((`a.fact.${fact}`) as MsgKey)).join(' · ')}
                </p>
              )}
              <div>
                <p className="muted" style={{ margin: 0, fontSize: 14 }}>
                  {t('a.moveChange')} {reviewMove.lossCp > 0 ? '−' : reviewMove.lossCp < 0 ? '+' : ''}{(Math.abs(reviewMove.lossCp) / 100).toFixed(2)} {t('a.pawns')}
                </p>
                <p className="muted" style={{ margin: '3px 0 0', fontSize: 12 }}>{t('a.moveChangeNote')}</p>
              </div>
              {reviewMove.bestPv?.length ? (
                <div style={{ background: 'var(--bg)', borderRadius: 10, padding: 12 }}>
                  <span className="overline">{t('a.mainLine')}</span>
                  <p className="mono" style={{ margin: '6px 0 0', lineHeight: 1.7, overflowWrap: 'anywhere' }}>
                    {pvToSan(reviewMove.fen, reviewMove.bestPv) || t('a.lineUnavailable')}
                  </p>
                </div>
              ) : (
                <p className="muted" style={{ margin: 0, fontSize: 13 }}>{t('a.lineUnavailable')}</p>
              )}
              <button className="btn ghost" style={{ alignSelf: 'flex-start', padding: '8px 14px', fontSize: 14 }} onClick={deepenPosition} disabled={deepBusy}>
                {deepBusy ? t('a.deepening') : t('a.deeper')}
              </button>
              {deepError && <p className="muted" style={{ margin: 0, fontSize: 13 }}>{t('a.deepError')}</p>}
              {deepLive && (
                <div style={{ background: 'var(--bg)', borderRadius: 10, padding: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div className="chart-head">
                    <span className="overline">{t('a.deepResult')}</span>
                    <b className="mono">{formatEval(deepLive)}</b>
                  </div>
                  <p style={{ margin: 0, fontSize: 14 }}>
                    {t('a.deepBest')} <b className="mono">{pvToSan(reviewMove.fen, deepLive.pv).split(' ')[0] || t('a.lineUnavailable')}</b>
                  </p>
                  <p className="mono" style={{ margin: 0, fontSize: 13, lineHeight: 1.7, overflowWrap: 'anywhere' }}>
                    {pvToSan(reviewMove.fen, deepLive.pv) || t('a.lineUnavailable')}
                  </p>
                </div>
              )}
            </div>
          )}

          {cur && (
            <div className="card swipe-zone" style={{ display: 'flex', flexDirection: 'column', gap: 12 }} onTouchStart={onSwipeStart} onTouchEnd={onSwipeEnd}>
              <div className="chart-head">
                <h2 style={{ fontSize: 20 }}>{moveLabel(cur.ply, cur.san)}</h2>
                {moments.length > 1 && <span className="swipe-hint muted" style={{ fontSize: 12 }}>{t('a.swipe')}</span>}
              </div>
              <p style={{ margin: 0 }}>
                {coachLine(s.lang, s.tone, { category: cur.category, played: cur.san, best: cur.bestSan, lossPct: lossPct(cur) })}
              </p>
              <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 14 }}>
                <span><span style={{ color: 'bad' }}>●</span> {t('a.played')} <b className="mono">{cur.san}</b></span>
                {cur.bestSan && <span><span style={{ color: 'good' }}>●</span> {t('a.best')} <b className="mono">{cur.bestSan}</b></span>}
              </div>
              {(() => {
                const k = findConcept(CONCEPT_FOR[cur.category])
                if (!k) return null
                return (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, background: 'var(--bg)', borderRadius: 12, padding: 16 }}>
                    <span className="overline">{t('a.concept')} : {k.name[s.lang]}</span>
                    <p className="muted" style={{ margin: 0, fontSize: 15 }}>{k.desc[s.lang]}</p>
                    {k.page && (
                      <Link to={`/concepts/${k.slug}`} style={{ fontWeight: 600, color: 'var(--accent)', fontSize: 14 }}>
                        {t('a.conceptMore')}
                      </Link>
                    )}
                  </div>
                )
              })()}
              {!branch && recommendedUci && (
                <button className="btn block" onClick={playBestMove}>{t('a.playBest')}</button>
              )}
              {branch && (
                <p className="muted" style={{ margin: 0, fontSize: 14 }}>{t('a.continueHint')}</p>
              )}
              <Link className="btn block" to="/exercices">{t('a.cta')}</Link>
            </div>
          )}
        </div>
      </section>

      {game.allMoves?.length ? (
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="chart-head">
            <h2>{t('a.allMoves')}</h2>
            <span className="muted" style={{ fontSize: 13 }}>{game.allMoves.length} {t('a.halfMoves')}</span>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {game.allMoves.map((move) => (
              <button
                key={move.ply}
                className="moment"
                aria-pressed={move.ply === pos}
                onClick={() => setPos(move.ply)}
                style={{ flex: '0 0 auto', minWidth: 68, justifyContent: 'center', border: move.ply === pos ? '1px solid var(--accent)' : undefined }}
              >
                <span className="mono">{moveLabel(move.ply, move.san)}</span>
                {move.category && <span className="badge" style={{ background: CAT_COLOR[move.category] }}>{t(CAT_KEY[move.category])}</span>}
              </button>
            ))}
          </div>
        </section>
      ) : (
        <p className="muted">{t('a.reviewUnavailable')}</p>
      )}

      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="chart-head"><h2>{t('a.curve')}</h2><span className="muted" style={{ fontSize: 14 }}>{t('a.curveSub')}</span></div>
        <svg viewBox={`0 0 ${W} ${H + 8}`} preserveAspectRatio="none" role="img" aria-label={t('a.curve')} style={{ width: '100%', height: 200, overflow: 'visible' }}>
          {[25, 50, 75].map((v) => <line key={v} x1="0" x2={W} y1={y(v)} y2={y(v)} style={{ stroke: 'var(--line)', strokeWidth: 1, vectorEffect: 'non-scaling-stroke', strokeDasharray: v === 50 ? undefined : '4 4' }} />)}
          <path d={`${line} L${W} ${H} L0 ${H} Z`} style={{ fill: 'var(--accent)', opacity: 0.12 }} />
          <path d={line} fill="none" style={{ stroke: 'var(--accent)', strokeWidth: 2.2, vectorEffect: 'non-scaling-stroke', strokeLinejoin: 'round' }} />
          <line x1={x(pos)} x2={x(pos)} y1="0" y2={H} style={{ stroke: 'var(--ink)', strokeWidth: 1, vectorEffect: 'non-scaling-stroke', opacity: 0.4 }} />
          {moments.map((m) => (
            <circle key={m.ply} cx={x(m.ply)} cy={y(myWin[m.ply + 1] ?? myWin[m.ply])} r="5" fill={CAT_COLOR[m.category]} stroke="var(--surface)" strokeWidth="2" />
          ))}
        </svg>
        <div className="row" style={{ gap: 14 }}>
          {moments.map((m) => <span key={m.ply} className="muted-inline"><span style={{ color: CAT_COLOR[m.category] }}>●</span> {moveLabel(m.ply, m.san)}</span>)}
        </div>
      </section>
    </main>
  )
}
