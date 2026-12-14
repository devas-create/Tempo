import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useSettings } from '../SettingsProvider'
import { loadGames, type AnalyzedGame } from '../data/games'
import { fetchProfile, type ChessComProfile } from '../chess/chesscom'
import {
  categoryCounts,
  computeMetrics,
  estimateSkillRatings,
  gameAccuracy,
  ratingSeries,
  sanitizeCpSeries,
  worstDomains,
  type RatingMode,
} from '../analysis/metrics'
import { RatingChart, Sparkline } from '../components/Charts'
import type { MsgKey } from '../i18n'

export function Bilan() {
  const { s, t } = useSettings()
  const games = useMemo(() => loadGames().filter((game) => game.timeClass === 'rapid').slice().sort((a, b) => +new Date(b.date) - +new Date(a.date)), [])
  const [profile, setProfile] = useState<ChessComProfile | null>(null)
  const [mode, setMode] = useState<RatingMode>('rapid')

  useEffect(() => {
    if (!s.pseudo) return
    fetchProfile(s.pseudo)
      .then(setProfile)
      .catch(() => setProfile(null))
  }, [s.pseudo])

  const metrics = useMemo(() => computeMetrics(games), [games])
  const counts = useMemo(() => categoryCounts(games), [games])
  const series = useMemo(() => ratingSeries(games, mode), [games, mode])
  const rapidSeries = useMemo(() => ratingSeries(games, 'rapid'), [games])
  const plan = useMemo(() => worstDomains(metrics.domains, 3), [metrics.domains])
  const priority = plan[0]
  const anchorRating = profile?.rapid ?? (rapidSeries.length ? rapidSeries[rapidSeries.length - 1].rating : null)
  const skillRatings = anchorRating === null ? [] : estimateSkillRatings(metrics.domains, anchorRating)
  const skillByKey = new Map(skillRatings.map((item) => [item.key, item] as const))

  const translate = (key: string) => t(key as MsgKey)

  if (games.length === 0) {
    return (
      <main className="page">
        <h1 style={{ fontSize: 36 }}>{t('nav.bilan')}</h1>
        <p className="muted">{t('bilan.empty')}</p>
        <div>
          <Link className="btn" to="/import">
            {t('import.start')}
          </Link>
        </div>
      </main>
    )
  }

  const initial = (s.pseudo || 'T')[0].toUpperCase()
  const statCards: { label: MsgKey; value: string; sub: string }[] = [
    {
      label: 'bilan.stat.rating',
      value: rapidSeries.length ? String(rapidSeries[rapidSeries.length - 1].rating) : '—',
      sub: rapidSeries.length >= 2 ? `${rapidSeries[rapidSeries.length - 1].rating - rapidSeries[0].rating >= 0 ? '+' : ''}${rapidSeries[rapidSeries.length - 1].rating - rapidSeries[0].rating} ${t('bilan.stat.ratingSpan')}` : t('bilan.stat.needMore'),
    },
    {
      label: 'bilan.stat.accuracy',
      value: metrics.accuracy !== null ? `${metrics.accuracy} %` : '—',
      sub: t('bilan.stat.accuracySub'),
    },
    {
      label: 'bilan.stat.blunders',
      value: String(metrics.blundersPerGame).replace('.', ','),
      sub: t('bilan.stat.blundersSub').replace('{n}', String(counts.mistake)),
    },
  ]

  return (
    <main className="page">
      <section className="profile-header">
        <div className="profile-id">
          {profile?.avatar ? (
            <img className="profile-avatar" src={profile.avatar} alt="" />
          ) : (
            <span className="profile-avatar" aria-hidden="true">
              {initial}
            </span>
          )}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
            <h1 style={{ margin: 0, font: "700 32px/1.1 'Space Grotesk', sans-serif", letterSpacing: '-0.015em' }}>
              {s.pseudo || t('nav.bilan')}
            </h1>
            <div className="chip-row">
              {profile?.rapid !== undefined && (
                <span className="chip">
                  <span className="dot" style={{ background: 'var(--accent)' }} />
                  {t('rating.rapid')} <span className="mono">{profile.rapid}</span>
                </span>
              )}
              {profile?.blitz !== undefined && (
                <span className="chip">
                  <span className="dot" style={{ background: 'var(--warn)' }} />
                  {t('rating.blitz')} <span className="mono">{profile.blitz}</span>
                </span>
              )}
              {profile?.tactics !== undefined && (
                <span className="chip">
                  {t('rating.puzzles')} <span className="mono">{profile.tactics}</span>
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="profile-actions">
          <span className="sample-note">
            {t('bilan.gamesNote').replace('{n}', String(games.length))}
          </span>
          <Link className="btn ghost" to="/">
            {t('bilan.changePseudo')}
          </Link>
        </div>
      </section>

      <section className="stat-row">
        {statCards.map((c) => (
          <div key={c.label} className="stat">
            <span className="stat-label">{t(c.label)}</span>
            <span className="stat-value">{c.value}</span>
            <span className="stat-sub">{c.sub}</span>
          </div>
        ))}
      </section>

      <section className="split">
        <div className="card chart-card">
          <div className="chart-head">
            <div>
              <h2>{t('bilan.chart.title')}</h2>
              <span className="muted" style={{ fontSize: 14 }}>
                {t('bilan.chart.sub')}
              </span>
            </div>
            <span className="seg" role="group" aria-label={t('bilan.chart.title')}>
              {(['rapid', 'blitz', 'bullet'] as RatingMode[]).map((m) => (
                <button key={m} aria-pressed={mode === m} onClick={() => setMode(m)} style={{ padding: '6px 12px' }}>
                  {t(`rating.${m}` as MsgKey)}
                </button>
              ))}
            </span>
          </div>
          {series.length >= 2 ? (
            <RatingChart series={series} />
          ) : (
            <p className="muted" style={{ fontSize: 14, margin: 0 }}>
              {t('bilan.chart.needMore')}
            </p>
          )}
        </div>
        {priority && (
          <div className="card priority-card">
            <span className="overline">{t('bilan.priority.overline')}</span>
            <h2 className="priority-title">{t(`domain.${priority.key}` as MsgKey)}</h2>
            <p className="muted" style={{ margin: 0, fontSize: 15 }}>
              {t(`plan.${priority.key}` as MsgKey)}
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <Link className="btn block" to="/exercices">
                {t('bilan.priority.cta')}
              </Link>
              <Link className="navlink center" to="/parties">
                {t('bilan.priority.seeGame')}
              </Link>
            </div>
          </div>
        )}
      </section>

      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <h2 className="section-title">{t('bilan.radar.title')}</h2>
          <span className="muted" style={{ fontSize: 14 }}>{t('bilan.radar.sub')}</span>
          <span className="muted" style={{ fontSize: 13 }}>{t('bilan.skills.method')}</span>
        </div>
        {skillRatings.length === 0 ? (
          <p className="muted">{t('bilan.skills.noAnchor')}</p>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 12 }}>
            {skillRatings.slice().sort((a, b) => (b.rating ?? -Infinity) - (a.rating ?? -Infinity)).map((skill) => (
              <article key={skill.key} style={{ border: '1px solid var(--line)', borderRadius: 14, padding: 16, display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
                  <h3 style={{ margin: 0, fontSize: 16 }}>{t(`domain.${skill.key}` as MsgKey)}</h3>
                  <strong className="mono" style={{ fontSize: 23, whiteSpace: 'nowrap' }}>{skill.rating}</strong>
                </div>
                <span className="muted" style={{ fontSize: 12 }}>{t('bilan.skills.elo')}</span>
                <p className="muted" style={{ margin: 0, fontSize: 14 }}>{t(`domainDetail.${skill.key}` as MsgKey)}</p>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12, color: 'var(--muted)' }}>
                  <span>{t('bilan.skills.sample').replace('{n}', String(skill.sampleSize))} · {t(skill.sampleSize < 10 ? 'bilan.skills.lowSample' : skill.sampleSize < 30 ? 'bilan.skills.mediumSample' : 'bilan.skills.highSample')}</span>
                  <span>{skill.delta === null ? '—' : `${skill.delta >= 0 ? '+' : ''}${skill.delta}`} {t('bilan.skills.vsAverage')}</span>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <h2 className="section-title">{t('bilan.plan.title')}</h2>
          <span className="muted" style={{ fontSize: 14 }}>
            {t('bilan.plan.sub')}
          </span>
        </div>
        <div className="plan-row">
          {plan.map((d, i) => (
            <div key={d.key} className="card plan-card">
              <div className="plan-head">
                <span className="overline">{t('bilan.plan.priority').replace('{n}', String(i + 1))}</span>
                <span className="mono strong">{skillByKey.get(d.key)?.rating ?? '—'} Elo</span>
              </div>
              <h3 className="plan-title">{t(`domain.${d.key}` as MsgKey)}</h3>
              <p className="muted" style={{ margin: 0, fontSize: 15 }}>
                {t(`plan.${d.key}` as MsgKey)}
              </p>
              <Link className="btn ghost block" to="/exercices" style={{ marginTop: 'auto' }}>
                {t('bilan.plan.cta')}
              </Link>
            </div>
          ))}
        </div>
        <span className="muted" style={{ fontSize: 13 }}>
          {t('bilan.plan.refresh')}
        </span>
      </section>

      <section className="card games-card">
        <div className="chart-head">
          <h2 className="section-title">{t('bilan.games.title')}</h2>
          <span className="muted" style={{ fontSize: 14 }}>
            {t('bilan.games.sub')}
          </span>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <div style={{ minWidth: 720 }}>
            <div className="games-head">
              <span>{t('bilan.games.opp')}</span>
              <span>{t('bilan.games.result')}</span>
              <span>{t('bilan.games.mode')}</span>
              <span>{t('bilan.games.acc')}</span>
              <span>{t('bilan.games.curve')}</span>
            </div>
            {games.map((g: AnalyzedGame) => (
              <Link key={g.id} className="rowlink" to={`/parties/${encodeURIComponent(g.id)}`}>
                <span className="strong">
                  {g.opponent}{' '}
                  {g.oppRating !== undefined && (
                    <span className="mono muted-inline">{g.oppRating}</span>
                  )}
                </span>
                <span className="strong" style={{ fontSize: 14, color: g.result === 'win' ? 'var(--good)' : g.result === 'loss' ? 'var(--bad)' : 'var(--muted)' }}>
                  {t(`bilan.${g.result}` as MsgKey)}
                </span>
                <span className="muted" style={{ fontSize: 14 }}>
                  {g.timeClass}
                </span>
                <span className="mono strong">{gameAccuracy(g) ?? '—'} %</span>
                <Sparkline values={sanitizeCpSeries(g.moves, g.color)} />
              </Link>
            ))}
          </div>
        </div>
      </section>
    </main>
  )
}
