import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useSettings } from '../SettingsProvider'
import { loadGames } from '../data/games'
import { gameAccuracy, sanitizeCpSeries } from '../analysis/metrics'
import { Sparkline } from '../components/Charts'

export function Parties() {
  const { s, t } = useSettings()
  const games = useMemo(() => loadGames().slice().sort((a, b) => +new Date(b.date) - +new Date(a.date)), [])
  const resColor = { win: 'var(--good)', loss: 'var(--bad)', draw: 'var(--muted)' } as const
  const resKey = { win: 'bilan.win', loss: 'bilan.loss', draw: 'bilan.draw' } as const

  return (
    <main className="page">
      <div>
        <h1 style={{ fontSize: 36 }}>{t('nav.games')}</h1>
        <p className="muted" style={{ maxWidth: 680 }}>{t('games.sub')}</p>
      </div>
      {games.length === 0 ? (
        <div className="empty">
          <p className="muted" style={{ margin: 0 }}>{t('bilan.empty')}</p>
          <Link className="btn" to="/import">{t('import.start')}</Link>
        </div>
      ) : (
        <section className="card games-card">
          <div className="games-head">
            <span>{t('games.col.opp')}</span><span>{t('games.col.result')}</span><span>{t('games.col.errors')}</span><span>{t('games.col.acc')}</span><span>{s.lang === 'fr' ? 'Courbe' : 'Curve'}</span><span />
          </div>
          {games.map((g) => {
            const acc = gameAccuracy(g)
            const big = g.errors.filter((e) => e.category !== 'inaccuracy').length
            return (
              <Link key={g.id} className="rowlink" to={`/parties/${encodeURIComponent(g.id)}`}>
                <span style={{ display: 'flex', flexDirection: 'column' }}>
                  <b>{g.opponent}</b>
                  <span className="muted-inline">{new Date(g.date).toLocaleDateString(s.lang)}{g.oppRating ? ` · ${g.oppRating}` : ''}</span>
                </span>
                <span style={{ fontWeight: 600, color: resColor[g.result] }}>{t(resKey[g.result])}</span>
                <span className="muted">{big} {t('bilan.mistakes')} · {g.errors.length - big} {t('bilan.inaccuracies')}</span>
                <span className="mono strong">{acc !== null ? `${acc} %` : '—'}</span>
                <span className="game-spark"><Sparkline values={sanitizeCpSeries(g.moves, g.color)} /></span>
                <span style={{ color: 'var(--accent)', fontWeight: 600, fontSize: 14 }}>{t('bilan.open')}</span>
              </Link>
            )
          })}
        </section>
      )}
    </main>
  )
}
