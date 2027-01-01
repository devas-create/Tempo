import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useSettings } from '../SettingsProvider'
import { findGame, type MoveError } from '../data/games'
import { savePendingExercise } from '../data/pendingExercise'
import { winPercent } from '../analysis/metrics'
import { Chess } from 'chess.js'
import { Board, type Arrow } from '../components/Board'
import { liveEval, formatEval, whiteWinPct, type LiveEval } from '../engine/shared'
import { coachLine } from '../coach'
import { explainMoveDetailed, motifConcept } from '../analysis/moveExplanations'
import { findConcept } from '../data/concepts'
import { curveAccuracy } from '../analysis/metrics'
import { principalVariationSan, rankMoveErrors } from '../analysis/moveReview'
import type { MsgKey } from '../i18n'
import { localSan } from '../analysis/explanationText'

const CAT_COLOR = { blunder: 'var(--bad)', mistake: 'var(--warn)', inaccuracy: 'var(--muted)' } as const
const CAT_KEY = { blunder: 'a.blunder', mistake: 'a.mistake', inaccuracy: 'a.inaccuracy' } as const

const moveLabel = (ply: number, san: string) => `${Math.floor(ply / 2) + 1}${ply % 2 ? '...' : '.'} ${san}`


export function Analyse() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { s, t } = useSettings()
  const game = useMemo(() => (id ? findGame(id) : undefined), [id])
  const fens = game?.allFens
  const cps = game?.allCp
  const mine = (cp: number) => (game?.color === 'white' ? cp : -cp)

  const moments = useMemo(
    () => (game ? rankMoveErrors(game.errors.filter((e) => e.fen), cps ?? [], game.color, 3) : []),
    [game, cps],
  )
  // Toutes mes erreurs, dans l'ordre de la partie : chacune a droit à son explication.
  const errors = useMemo(
    () => (game ? game.errors.filter((e) => e.fen).sort((a, b) => a.ply - b.ply) : []),
    [game],
  )
  // « ?coup=N » ouvre directement la position demandée (liens du bilan).
  const [searchParams] = useSearchParams()
  const asked = Number(searchParams.get('coup') ?? NaN)
  const start = Number.isInteger(asked) && asked >= 0 && asked < (fens?.length ?? 0) ? asked : moments[0]?.ply ?? 0
  const [pos, setPos] = useState(start)
  useEffect(() => setPos(start), [moments, start])
  const last = (fens?.length ?? 1) - 1

  // Navigation au doigt : glisser sur les cartes change de moment (l'échiquier garde son drag).
  const swipeStart = useRef<{ x: number; y: number } | null>(null)
  const onSwipeStart = (e: React.TouchEvent) => {
    const touch = e.touches[0]
    swipeStart.current = { x: touch.clientX, y: touch.clientY }
  }
  const navigateMoment = (direction: -1 | 1) => {
    const currentIndex = moments.findIndex((moment) => moment.ply === pos)
    if (currentIndex >= 0) {
      const target = moments[currentIndex + direction]
      if (target) setPos(target.ply)
      return
    }
    // Si l'utilisateur a parcouru les coups manuellement, rejoindre le prochain moment clé.
    const target = direction > 0
      ? moments.find((moment) => moment.ply > pos)
      : moments.slice().reverse().find((moment) => moment.ply < pos)
    if (target) setPos(target.ply)
  }

  const onSwipeEnd = (e: React.TouchEvent) => {
    const start = swipeStart.current
    swipeStart.current = null
    if (!start || moments.length < 2) return
    const touch = e.changedTouches[0]
    const dx = touch.clientX - start.x
    const dy = touch.clientY - start.y
    if (Math.abs(dx) < 56 || Math.abs(dx) < 1.6 * Math.abs(dy)) return
    navigateMoment(dx < 0 ? 1 : -1)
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
  const [showBest, setShowBest] = useState(false)
  const shownFen = branch ? branch.fen : fens?.[pos]
  useEffect(() => setBranch(null), [pos, game])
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
    const plies = cps.slice(0, -1).map((_, p) => p).filter((p) => isMyMove(p) === mineSide)
    return curveAccuracy(cps, plies, (game.color === 'white') === mineSide ? 'white' : 'black')
  }
  const myAcc = sideAcc(true)
  const oppAcc = sideAcc(false)
  // L'explication reste affichée quand on avance d'un coup pour voir le coup joué.
  const cur = errors.find((m) => m.ply === pos) ?? errors.find((m) => m.ply === pos - 1)
  const beforeMove = cur?.ply === pos
  const storedReview = cur ? game.moves?.find((move) => move.ply === cur.ply) : undefined
  // Explication riche : on a besoin de l'éval avant/après le coup (point de vue des Blancs).
  const beforeCp = cur ? cps[cur.ply] : undefined
  const afterCp = cur ? cps[cur.ply + 1] : undefined
  const explanation = cur && beforeCp !== undefined && afterCp !== undefined
    ? explainMoveDetailed(s.lang, {
        fen: cur.fen ?? fens[cur.ply],
        san: cur.san,
        bestSan: cur.bestSan,
        bestUci: cur.bestUci,
        bestMate: storedReview?.bestMate ?? undefined,
        bestPv: storedReview?.bestPv,
        replyPv: game.allMoves?.[cur.ply + 1]?.bestPv,
        strict: true,
        beforeCp,
        afterCp,
        color: game.color,
        ply: cur.ply,
        level: s.target,
      })
    : undefined
  const pvSan = cur ? principalVariationSan(cur.fen ?? fens[cur.ply], storedReview?.bestPv) : []
  const arrows: Arrow[] = []
  const hl: string[] = []
  if (beforeMove && cur?.bestUci) arrows.push({ from: cur.bestUci.slice(0, 2), to: cur.bestUci.slice(2, 4), color: 'good' })
  if (beforeMove && cur?.playedUci) {
    arrows.push({ from: cur.playedUci.slice(0, 2), to: cur.playedUci.slice(2, 4), color: 'bad' })
    hl.push(cur.playedUci.slice(0, 2))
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
  const playBestMove = () => {
    if (!cur?.bestUci || !fens[pos]) return
    try {
      const c = new Chess(fens[pos])
      const uci = cur.bestUci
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

  // Transformer l'erreur affichée en exercice immédiat : la position est
  // transmise à la page Exercices, qui ouvre la séance sur ce coup précis.
  const practiceThis = () => {
    if (!cur?.bestUci || !cur.fen) return
    let playedUci = cur.playedUci ?? ''
    if (!playedUci) {
      try {
        const played = new Chess(cur.fen).move(cur.san)
        if (!played) return
        playedUci = played.from + played.to + (played.promotion ?? '')
      } catch {
        return
      }
    }
    savePendingExercise({
      gameId: game.id,
      ply: cur.ply,
      fen: cur.fen,
      best: cur.bestSan ?? '',
      bestUci: cur.bestUci,
      played: cur.san,
      playedUci,
      opponent: game.opponent,
      category: cur.category,
      loss: lossPct(cur),
    })
    navigate('/exercices')
  }

  // Toucher la courbe ouvre ce coup ; près d'une erreur, on se cale sur elle pour l'expliquer.
  const seekCurve = (e: React.MouseEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    if (!box.width) return
    const i = Math.round(Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)) * last)
    const near = errors
      .filter((m) => Math.abs(m.ply + 1 - i) <= 1)
      .sort((a, b) => Math.abs(a.ply + 1 - i) - Math.abs(b.ply + 1 - i))[0]
    setPos(near ? near.ply : i)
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
              {branch ? t('a.free') : pos === 0 ? t('a.start') : localSan(s.lang, moveLabel(pos - 1, game.allSans?.[pos - 1] ?? ''))} · {turnIsMe ? t('a.yourTurn') : t('a.oppTurn')}
            </span>
            <span className="tabrow">
              <button className="btn ghost" style={{ padding: '6px 14px', minWidth: 44, minHeight: 44 }} onClick={() => setPos(Math.max(0, pos - 1))} aria-label={t('a.prev')}>←</button>
              <button className="btn ghost" style={{ padding: '6px 14px', minWidth: 44, minHeight: 44 }} onClick={() => setPos(Math.min(last, pos + 1))} aria-label={t('a.next')}>→</button>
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
              {!branch && beforeMove && cur?.bestUci && (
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
                <b className="mono">{localSan(s.lang, moveLabel(m.ply, m.san))}</b>
                <span className="muted" style={{ marginLeft: 'auto' }}>−{lossPct(m)} %</span>
              </button>
            ))}
            {errors.length > moments.length && (
              <details>
                <summary style={{ cursor: 'pointer', fontWeight: 600, fontSize: 14, minHeight: 44, display: 'flex', alignItems: 'center' }}>
                  {t('a.allErrors')} ({errors.length})
                </summary>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {errors.map((m) => (
                    <button key={m.ply} className="moment" aria-pressed={m.ply === cur?.ply} onClick={() => setPos(m.ply)}>
                      <span className="badge" style={{ background: CAT_COLOR[m.category] }}>{t(CAT_KEY[m.category])}</span>
                      <b className="mono">{localSan(s.lang, moveLabel(m.ply, m.san))}</b>
                      <span className="muted" style={{ marginLeft: 'auto' }}>−{lossPct(m)} %</span>
                    </button>
                  ))}
                </div>
              </details>
            )}
          </div>

          {cur && (
            <div className="card swipe-zone" style={{ display: 'flex', flexDirection: 'column', gap: 12 }} onTouchStart={onSwipeStart} onTouchEnd={onSwipeEnd}>
              <div className="chart-head">
                <h2 style={{ fontSize: 20 }}>{localSan(s.lang, moveLabel(cur.ply, cur.san))}</h2>
                {moments.length > 1 && <span className="swipe-hint muted" style={{ fontSize: 12 }}>{t('a.swipe')}</span>}
              </div>
              {explanation?.motif && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span className="badge" style={{ background: 'var(--accent)' }}>{explanation.motifLabel}</span>
                  <span className="muted" style={{ fontSize: 13 }}>{t('a.tacticalPoint')}</span>
                  {motifConcept(explanation.motif) && (
                    <Link to={`/concepts/${motifConcept(explanation.motif)}`} style={{ fontSize: 13, fontWeight: 600, color: 'var(--accent)' }}>
                      {t('a.conceptMore')}
                    </Link>
                  )}
                </div>
              )}
              {explanation ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {explanation.facts.map((fact, index) => (
                    <p key={index} style={{ margin: 0 }}>
                      {index > 0 && fact.motif === undefined && <span className="muted" style={{ marginRight: 6 }}>—</span>}
                      {fact.text}
                    </p>
                  ))}
                </div>
              ) : (
                <p style={{ margin: 0 }}>
                  {localSan(s.lang, coachLine(s.lang, s.tone, { category: cur.category, played: cur.san, best: cur.bestSan, lossPct: lossPct(cur) }))}
                </p>
              )}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: 12, borderRadius: 10, background: 'var(--bg)' }}>
                  <b style={{ fontSize: 13 }}>{t('a.gameLine')}</b>
                  <span><span style={{ color: 'var(--bad)' }}>●</span> <b className="mono">{localSan(s.lang, cur.san)}</b></span>
                </div>
                {cur.bestSan && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: 12, borderRadius: 10, background: 'var(--bg)' }}>
                    <b style={{ fontSize: 13 }}>{t('a.best')}</b>
                    <span><span style={{ color: 'var(--good)' }}>●</span> <b className="mono">{localSan(s.lang, cur.bestSan)}</b></span>
                  </div>
                )}
              </div>
              {pvSan.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, background: 'var(--bg)', borderRadius: 12, padding: 14 }}>
                  <b style={{ fontSize: 14 }}>{t('a.engineLine')}</b>
                  <p className="mono" style={{ margin: 0, lineHeight: 1.7, overflowWrap: 'anywhere' }}>{pvSan.map((san) => localSan(s.lang, san)).join(' · ')}</p>
                  <span className="muted" style={{ fontSize: 12 }}>{t('a.engineLineHint')}</span>
                </div>
              )}
              {(() => {
                const motifSlug = explanation?.motif ? motifConcept(explanation.motif) : undefined
                // Sans motif établi, mieux vaut ne proposer aucun concept qu'un concept au hasard.
                if (!motifSlug) return null
                const k = findConcept(motifSlug)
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
              {!branch && beforeMove && cur.bestUci && (
                <button className="btn block" onClick={playBestMove}>{t('a.playBest')}</button>
              )}
              {branch && (
                <p className="muted" style={{ margin: 0, fontSize: 14 }}>{t('a.continueHint')}</p>
              )}
              {cur.fen && cur.bestUci ? (
                <>
                  <button className="btn block" onClick={practiceThis}>{t('a.cta')}</button>
                  <p className="muted" style={{ margin: 0, fontSize: 13 }}>{t('a.practiceThis')}</p>
                </>
              ) : (
                <Link className="btn block" to="/exercices">{t('a.cta')}</Link>
              )}
            </div>
          )}
        </div>
      </section>

      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="chart-head"><h2>{t('a.curve')}</h2><span className="muted" style={{ fontSize: 14 }}>{t('a.curveSub')}</span></div>
        <svg viewBox={`0 0 ${W} ${H + 8}`} preserveAspectRatio="none" role="img" aria-label={t('a.curve')} onClick={seekCurve} style={{ cursor: 'pointer', width: '100%', height: 200, overflow: 'visible' }}>
          {[25, 50, 75].map((v) => <line key={v} x1="0" x2={W} y1={y(v)} y2={y(v)} style={{ stroke: 'var(--line)', strokeWidth: 1, vectorEffect: 'non-scaling-stroke', strokeDasharray: v === 50 ? undefined : '4 4' }} />)}
          <path d={`${line} L${W} ${H} L0 ${H} Z`} style={{ fill: 'var(--accent)', opacity: 0.12 }} />
          <path d={line} fill="none" style={{ stroke: 'var(--accent)', strokeWidth: 2.2, vectorEffect: 'non-scaling-stroke', strokeLinejoin: 'round' }} />
          <line x1={x(pos)} x2={x(pos)} y1="0" y2={H} style={{ stroke: 'var(--ink)', strokeWidth: 1, vectorEffect: 'non-scaling-stroke', opacity: 0.4 }} />
          {errors.map((m) => (
            <circle key={m.ply} cx={x(m.ply + 1)} cy={y(myWin[m.ply + 1] ?? myWin[m.ply])} r={moments.some((k) => k.ply === m.ply) ? 5 : 3.5} fill={CAT_COLOR[m.category]} stroke="var(--surface)" strokeWidth="2" />
          ))}
        </svg>
        <div className="row" style={{ gap: 14 }}>
          {moments.map((m) => <span key={m.ply} className="muted-inline"><span style={{ color: CAT_COLOR[m.category] }}>●</span> {localSan(s.lang, moveLabel(m.ply, m.san))}</span>)}
        </div>
      </section>
    </main>
  )
}
