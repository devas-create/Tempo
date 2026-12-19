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
import { Radar, RatingChart, Sparkline } from '../components/Charts'
import { getSkillTheme } from '../analysis/skillTaxonomy'
import { buildPlayerProfile } from '../analysis/playerProfile'
import { computeTacticalRatings } from '../analysis/tacticalRating'
import { PUZZLE_THEMES } from '../analysis/puzzleSelection'
import { loadTrainingAttempts } from '../data/trainingProgress'
import { summarizeTrainingTransfer } from '../analysis/trainingTransfer'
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
  const playerProfile = useMemo(() => buildPlayerProfile(games), [games])
  const counts = useMemo(() => categoryCounts(games), [games])
  const series = useMemo(() => ratingSeries(games, mode), [games, mode])
  const rapidSeries = useMemo(() => ratingSeries(games, 'rapid'), [games])
  const plan = useMemo(() => worstDomains(metrics.domains, 3), [metrics.domains])
  const priority = plan[0]
  const anchorRating = profile?.rapid ?? (rapidSeries.length ? rapidSeries[rapidSeries.length - 1].rating : null)
  const skillRatings = anchorRating === null ? [] : estimateSkillRatings(metrics.domains, anchorRating)
  const skillByKey = new Map(skillRatings.map((item) => [item.key, item] as const))
  const observedDomains = metrics.domains.filter((domain) => domain.sampleSize > 0)
  // Motifs réellement observés, les faiblesses d'abord (récurrentes, puis isolées), puis par nombre d'occasions manquées.
  const evidenceRank = { recurring: 0, isolated: 1, insufficient: 2 } as const
  const trainingAttempts = useMemo(() => loadTrainingAttempts(), [])
  const tactical = useMemo(() => computeTacticalRatings(trainingAttempts), [trainingAttempts])
  const transfer = useMemo(() => summarizeTrainingTransfer(games, trainingAttempts), [games, trainingAttempts])
  const tacticName = (theme: string) => getSkillTheme(theme)?.label[s.lang] ?? PUZZLE_THEMES.find((item) => item.angle === theme)?.[s.lang] ?? theme
  const tacticRows = metrics.skillDiagnostics
    .filter((item) => item.themeId !== 'hanging-piece' && item.opportunities > 0)
    .sort((a, b) => evidenceRank[a.evidence] - evidenceRank[b.evidence] || b.missed - a.missed || b.opportunities - a.opportunities)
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
            <RatingChart series={series} peakLabel={t('bilan.chart.peak')} lang={s.lang} />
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

      <section className="card">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <h2 className="section-title">{t('bilan.radar.title')}</h2>
          <span className="muted" style={{ fontSize: 14 }}>
            {t('bilan.radar.sub')}
          </span>
        </div>
        <Radar
          domains={observedDomains}
          t={translate}
          valueLabel={(d) => {
            const rating = skillByKey.get(d.key)?.rating
            return rating ? rating.toLocaleString() : ''
          }}
        />
      </section>

      <section className="card">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <h2 className="section-title">{s.lang === 'fr' ? 'Ton profil de progression' : 'Your development profile'}</h2>
          <span className="muted" style={{ fontSize: 14 }}>
            {s.lang === 'fr'
              ? `Comparaison des ${playerProfile.recentGames} parties rapides les plus récentes avec les ${playerProfile.previousGames} précédentes. Une tendance n’est affichée qu’avec assez de données dans les deux périodes.`
              : `Comparing your ${playerProfile.recentGames} most recent rapid games with the ${playerProfile.previousGames} before them. Trends appear only when both periods have enough data.`}
          </span>
          <span className="muted" style={{ fontSize: 12 }}>
            {s.lang === 'fr'
              ? 'La stabilité des pertes est volontairement exclue : elle ne mesure pas la qualité du jeu.'
              : 'Loss stability is intentionally excluded: it does not measure playing strength.'}
          </span>
        </div>
        <div className="ranking" style={{ marginTop: 14 }}>
          {playerProfile.skills.map((skill) => {
            const statusLabels = {
              strength: s.lang === 'fr' ? 'Point fort à entretenir' : 'Strength to maintain',
              'strength-improving': s.lang === 'fr' ? 'Point fort en progrès' : 'Strength improving',
              'strength-declining': s.lang === 'fr' ? 'Point fort en recul' : 'Strength declining',
              'persistent-weakness': s.lang === 'fr' ? 'Difficulté persistante' : 'Persistent weakness',
              'weakness-improving': s.lang === 'fr' ? 'Difficulté en amélioration' : 'Weakness improving',
              declining: s.lang === 'fr' ? 'En recul' : 'Declining',
              progressing: s.lang === 'fr' ? 'En progression' : 'Progressing',
              stable: s.lang === 'fr' ? 'Stable' : 'Stable',
              insufficient: s.lang === 'fr' ? 'Données insuffisantes' : 'Not enough data',
            }
            return (
              <div key={skill.key} className="ranking-row">
                <span className="ranking-name">{t(`domain.${skill.key}` as MsgKey)}</span>
                <span className="mono strong">{skill.score === null ? '—' : `${skill.score}/100`}</span>
                <span className="muted" style={{ gridColumn: '1 / -1', fontSize: 13 }}>
                  {statusLabels[skill.status]}
                  {skill.change !== null ? ` · ${skill.change > 0 ? '+' : ''}${skill.change} pts` : ''}
                </span>
                <span className="muted" style={{ gridColumn: '1 / -1', fontSize: 12 }}>
                  {s.lang === 'fr'
                    ? `${skill.recentPositions} positions récentes · ${skill.previousPositions} dans la période précédente`
                    : `${skill.recentPositions} recent positions · ${skill.previousPositions} in the previous period`}
                </span>
              </div>
            )
          })}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 18 }}>
          <h3 style={{ margin: 0, fontSize: 16 }}>{s.lang === 'fr' ? 'Axes d’entraînement proposés' : 'Suggested training focus'}</h3>
          {playerProfile.trainingFocus.length === 0 ? (
            <p className="muted" style={{ margin: 0, fontSize: 14 }}>
              {s.lang === 'fr' ? 'Il faut davantage de parties comparables avant de proposer un programme personnalisé fiable.' : 'More comparable games are needed before suggesting a reliable personalized plan.'}
            </p>
          ) : playerProfile.trainingFocus.map((focus) => (
            <div key={focus.key} className="row" style={{ justifyContent: 'space-between', gap: 12 }}>
              <span className="strong">{t(`domain.${focus.key}` as MsgKey)}</span>
              <span className="muted" style={{ fontSize: 13, textAlign: 'right' }}>
                {s.lang === 'fr'
                  ? focus.kind === 'target' ? 'Travail ciblé' : focus.kind === 'consolidate' ? 'Consolider' : 'Entretenir'
                  : focus.kind === 'target' ? 'Targeted work' : focus.kind === 'consolidate' ? 'Consolidate' : 'Maintain'}
                {' · '}{s.lang === 'fr' ? focus.reason : focus.kind === 'target' ? 'Observed weakness across two comparable periods.' : focus.kind === 'consolidate' ? 'Consolidate progress or review a recent decline.' : 'Maintain this strength to prevent regression.'}
              </span>
            </div>
          ))}
        </div>
      </section>

      <section className="card">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <h2 className="section-title">{t('bilan.skills.title')}</h2>
          <span className="muted" style={{ fontSize: 14 }}>
            {t('bilan.skills.sub')}
          </span>
        </div>
        <div className="ranking" style={{ marginTop: 14 }}>
          {observedDomains
            .slice()
            .sort((a, b) => (skillByKey.get(b.key)?.rating ?? -Infinity) - (skillByKey.get(a.key)?.rating ?? -Infinity))
            .map((d) => {
              const skill = skillByKey.get(d.key)
              const rating = skill?.rating ?? null
              const width = rating === null ? 0 : Math.max(0, Math.min(100, ((rating - 400) / 2600) * 100))
              return (
                <div key={d.key} className="ranking-row">
                  <span className="ranking-name">{t(`domain.${d.key}` as MsgKey)}</span>
                  <span className="mono strong">{rating === null ? '—' : rating.toLocaleString()} <span className="muted">Tempo</span></span>
                  <div className="ranking-bar">
                    <div style={{ height: '100%', width: `${width}%`, background: 'var(--accent)', borderRadius: 99 }} />
                  </div>
                  <span className="muted" style={{ gridColumn: '1 / -1', fontSize: 13 }}>
                    {t(`domainDetail.${d.key}` as MsgKey)}
                  </span>
                  <span className="muted" style={{ gridColumn: '1 / -1', fontSize: 12 }}>
                    {t(`bilan.skills.sample.${d.key}` as MsgKey).replace('{n}', String(skill?.sampleSize ?? 0))} · {t((skill?.sampleSize ?? 0) < 10 ? 'bilan.skills.lowSample' : (skill?.sampleSize ?? 0) < 30 ? 'bilan.skills.mediumSample' : 'bilan.skills.highSample')}
                  </span>
                </div>
              )
            })}
        </div>
        <p className="muted" style={{ margin: '14px 0 0', fontSize: 12 }}>
          {t('bilan.skills.method')}
        </p>
        <Link className="navlink" to="/statistiques" style={{ display: 'inline-flex', marginTop: 10 }}>
          {t('statsGuide.title')}
        </Link>
      </section>

      <section style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <h2 className="section-title">{t('bilan.plan.title')}</h2>
          <span className="muted" style={{ fontSize: 14 }}>
            {s.lang === 'fr'
            ? 'Les domaines les moins bien notés parmi ceux qui ont assez d’observations. C’est un repère, pas une preuve de faiblesse ni une prédiction des points que tu vas gagner.'
            : 'The lowest-scoring areas among those with enough observations. This is a guide, not proof of a weakness or a prediction of rating gains.'}
          </span>
        </div>
        <div className="plan-row">
          {plan.length === 0 ? (
            <p className="muted" style={{ margin: 0, fontSize: 14 }}>
              {s.lang === 'fr'
                ? 'Pas encore assez d’observations dans un domaine pour établir une priorité fiable. Tempo préfère attendre plutôt que de te donner une fausse faiblesse.'
                : 'There are not enough observations in any area to set a reliable priority yet. Tempo would rather wait than label a false weakness.'}
            </p>
          ) : plan.map((d, i) => (
            <div key={d.key} className="card plan-card">
              <div className="plan-head">
                <span className="overline">{t('bilan.plan.priority').replace('{n}', String(i + 1))}</span>
                <span className="mono strong">{skillByKey.get(d.key)?.rating ?? '—'} Tempo</span>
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

      <section className="card tactics-card">
        <div className="chart-head">
          <h2 className="section-title">{t('bilan.tactics.title')}</h2>
          <span className="muted" style={{ fontSize: 14 }}>
            {t('bilan.tactics.sub')}
          </span>
        </div>
        {tacticRows.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            {t('bilan.tactics.empty')}
          </p>
        ) : (
          <ul className="tactic-list">
            {tacticRows.map((row) => (
              <li key={row.themeId} className="tactic-row">
                <span className="strong tactic-name">{getSkillTheme(row.themeId)?.label[s.lang] ?? row.themeId}</span>
                <span className="tactic-bar" aria-hidden="true">
                  <span className="tactic-bar-found" style={{ width: `${(row.found / row.opportunities) * 100}%` }} />
                  <span className="tactic-bar-missed" style={{ width: `${(row.missed / row.opportunities) * 100}%` }} />
                </span>
                <span className="mono tactic-counts">
                  <span style={{ color: 'var(--good)' }}>{row.found} {t(row.found > 1 ? 'bilan.tactics.found.many' : 'bilan.tactics.found.one')}</span>
                  {' · '}
                  <span style={{ color: row.missed > 0 ? 'var(--bad)' : 'var(--muted)' }}>{row.missed} {t(row.missed > 1 ? 'bilan.tactics.missed.many' : 'bilan.tactics.missed.one')} {row.missedRate !== null ? `(${Math.round(row.missedRate * 100)} %)` : ''}</span>
                </span>
                <span className={`pill tactic-pill ${row.evidence}`}>
                  {t(row.evidence === 'recurring' ? 'bilan.tactics.recurring' : row.evidence === 'isolated' ? 'bilan.tactics.isolated' : 'bilan.tactics.ok')}
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="muted" style={{ margin: 0, fontSize: 12 }}>
          {t('bilan.tactics.method')}
        </p>
      </section>

      <section className="card prog-card">
        <div className="chart-head">
          <h2 className="section-title">{t('bilan.prog.title')}</h2>
          <span className="muted" style={{ fontSize: 14 }}>
            {t('bilan.prog.sub')}
          </span>
        </div>
        {!tactical.overall ? (
          <>
            <p className="muted" style={{ margin: 0 }}>
              {t('bilan.prog.empty')}
            </p>
            <Link className="btn" to="/puzzles" style={{ alignSelf: 'flex-start' }}>
              {t('bilan.prog.cta')}
            </Link>
          </>
        ) : (
          <>
            <div className="prog-head">
              <div>
                <div className="muted" style={{ fontSize: 14 }}>{t('bilan.prog.level')}</div>
                <div className="prog-level mono">{tactical.overall.provisional ? '~' : ''}{tactical.overall.rating}</div>
              </div>
              {tactical.overall.change !== null && (
                <div className="prog-change" style={{ color: tactical.overall.trend === 'improving' ? 'var(--good)' : tactical.overall.trend === 'declining' ? 'var(--bad)' : 'var(--muted)' }}>
                  {tactical.overall.trend === 'stable'
                    ? t('bilan.prog.flat')
                    : t(tactical.overall.change > 0 ? 'bilan.prog.up' : 'bilan.prog.down').replace('{n}', `${tactical.overall.change > 0 ? '+' : ''}${tactical.overall.change}`)}
                </div>
              )}
            </div>
            {tactical.overall.provisional && (
              <p className="muted" style={{ margin: 0, fontSize: 13 }}>{t('bilan.prog.provisional')}</p>
            )}
            <RatingChart
              series={tactical.overall.history.map((point) => ({ date: point.date, rating: Math.round(point.rating) }))}
              peakLabel={t('bilan.chart.peak')}
              lang={s.lang}
            />
            <h3 style={{ fontSize: 16 }}>{t('bilan.prog.byTheme')}</h3>
            <ul className="prog-list">
              {tactical.themes.map((item) => (
                <li key={item.theme} className="prog-row">
                  <span className="strong prog-name">{tacticName(item.theme)}</span>
                  <span className="prog-spark"><Sparkline values={item.history.map((point) => point.rating)} /></span>
                  <span className="mono prog-rating">
                    {item.attempts < 5 ? t('bilan.prog.calibrating') : `${item.provisional ? '~' : ''}${item.rating}`}
                    {item.change !== null && item.trend !== 'stable' && (
                      <span style={{ color: item.change > 0 ? 'var(--good)' : 'var(--bad)' }}> {item.change > 0 ? '▲' : '▼'}{Math.abs(item.change)}</span>
                    )}
                  </span>
                  <span className="muted prog-count">{t('bilan.prog.count').replace('{n}', String(item.attempts))}</span>
                </li>
              ))}
            </ul>
          </>
        )}
        <p className="muted" style={{ margin: 0, fontSize: 12 }}>
          {t('bilan.prog.method')}
        </p>
      </section>

      <section className="card">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <h2 className="section-title">{t('bilan.transfer.title')}</h2>
          <span className="muted" style={{ fontSize: 14 }}>{t('bilan.transfer.sub')}</span>
        </div>
        {transfer.length === 0 ? (
          <p className="muted" style={{ margin: '12px 0 0', fontSize: 14 }}>{t('bilan.transfer.empty')}</p>
        ) : (
          <div className="ranking" style={{ marginTop: 14 }}>
            {transfer.map((item) => (
              <div key={item.domain} className="ranking-row">
                <span className="ranking-name">{t(`domain.${item.domain}` as MsgKey)}</span>
                <span className="mono strong">
                  {item.change === null ? '—' : `${item.change > 0 ? '+' : ''}${item.change} pts`}
                </span>
                <span className="muted" style={{ gridColumn: '1 / -1', fontSize: 13 }}>
                  {t(`bilan.transfer.${item.status}` as MsgKey)}
                </span>
                <span className="muted" style={{ gridColumn: '1 / -1', fontSize: 12 }}>
                  {t('bilan.transfer.evidence')
                    .replace('{attempts}', String(item.attempts))
                    .replace('{before}', String(item.beforeGames))
                    .replace('{after}', String(item.afterGames))}
                  {item.beforeScore !== null && item.afterScore !== null
                    ? ` · ${item.beforeScore} → ${item.afterScore}/100`
                    : ''}
                </span>
              </div>
            ))}
          </div>
        )}
        <p className="muted" style={{ margin: '12px 0 0', fontSize: 12 }}>{t('bilan.transfer.method')}</p>
      </section>

      <section className="card games-card">
        <div className="chart-head">
          <h2 className="section-title">{t('bilan.games.title')}</h2>
          <span className="muted" style={{ fontSize: 14 }}>
            {t('bilan.games.sub')}
          </span>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <div className="games-scroll">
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
