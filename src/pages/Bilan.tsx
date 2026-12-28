import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useSettings } from '../SettingsProvider'
import { loadGames } from '../data/games'
import { fetchProfile, type ChessComProfile, type TimeClass } from '../chess/chesscom'
import {
  categoryCounts,
  computeMetrics,
  ratingSeries,
  type DomainScore,
} from '../analysis/metrics'
import { Radar, RatingChart, Sparkline } from '../components/Charts'
import { TimeCard } from '../components/TimeCard'
import { FocusCard } from '../components/FocusCard'
import { getSkillTheme } from '../analysis/skillTaxonomy'
import { trainingDomainForExercise } from '../analysis/trainingPlan'
import { buildPlayerProfile } from '../analysis/playerProfile'
import { computeTacticalRatings } from '../analysis/tacticalRating'
import { estimateRealLevel } from '../analysis/realLevel'
import { detectPlayerStyle } from '../analysis/playerStyle'
import { summarizePawnStructure } from '../analysis/pawnStructure'
import { loadBotGames } from '../data/botGames'
import { LICHESS_ANGLE, PUZZLE_THEMES } from '../analysis/puzzleSelection'
import { loadTrainingAttempts } from '../data/trainingProgress'
import type { MsgKey } from '../i18n'
import { compareDomains, comparisonFor, MIN_COMPARE_GAMES, type DomainComparison } from '../analysis/domainComparison'

/** Nombre de parties les plus récentes prises en compte dans les stats. */
const RECENT_GAMES = 50

function DomainVersus({ item }: { item: DomainComparison | undefined }) {
  const { t } = useSettings()
  if (!item || item.games < MIN_COMPARE_GAMES || item.me === null || item.opponent === null) return null
  const color = item.verdict === 'better' ? 'var(--good)' : item.verdict === 'worse' ? 'var(--bad)' : 'var(--muted)'
  return (
    <span style={{ gridColumn: '1 / -1', fontSize: 14 }}>
      <strong style={{ color }}>{t(`bilan.versus.${item.verdict}` as MsgKey)}</strong>
      {' · '}{t('bilan.versus.line').replace('{me}', String(item.me)).replace('{opp}', String(item.opponent))}
    </span>
  )
}

function fmtPct(value: number | null): string {
  return value === null ? '—' : `${Math.round(value * 100)} %`
}

export function Bilan() {
  const { s, t } = useSettings()
  const [cadence, setCadence] = useState<TimeClass>('rapid')
  const games = useMemo(() => loadGames().filter((game) => game.timeClass === cadence).slice().sort((a, b) => +new Date(b.date) - +new Date(a.date)), [cadence])
  const [profile, setProfile] = useState<ChessComProfile | null>(null)

  useEffect(() => {
    if (!s.pseudo) return
    fetchProfile(s.pseudo)
      .then(setProfile)
      .catch(() => setProfile(null))
  }, [s.pseudo])

  // Les stats portent sur les parties récentes, pour suivre ton niveau actuel ; la courbe d'Elo garde tout.
  const recent = useMemo(() => games.slice(0, RECENT_GAMES), [games])
  const metrics = useMemo(() => computeMetrics(recent), [recent])
  const comparison = useMemo(() => compareDomains(recent), [recent])
  const playerProfile = useMemo(() => buildPlayerProfile(games), [games])
  const counts = useMemo(() => categoryCounts(recent), [recent])
  const series = useMemo(() => ratingSeries(games), [games])
  const plan = playerProfile.trainingFocus.slice(0, 3)
  // Une mesure stable n'est pas une priorité : sans recul ni progrès, pas de carte.
  const priority = plan[0]?.kind === 'maintain' ? undefined : plan[0]
  // Un exemple concret de la priorité, pris dans les parties : la plus grosse erreur du domaine concerné.
  const priorityExample = useMemo(() => {
    if (!priority) return null
    let best: { gameId: string; opponent: string; ply: number; san: string; bestSan?: string; lossCp: number } | null = null
    for (const game of games) {
      for (const error of game.errors ?? []) {
        if (!error.fen) continue
        if (trainingDomainForExercise(error.category, error.fen) !== priority.key) continue
        if (!best || error.lossCp > best.lossCp) {
          best = { gameId: game.id, opponent: game.opponent, ply: error.ply, san: error.san, bestSan: error.bestSan, lossCp: error.lossCp }
        }
      }
    }
    return best
  }, [priority, games])
  // La stabilité des pertes décrit une dispersion, pas une compétence : on la
  // conserve dans les métriques internes mais on ne l'affiche pas comme un axe de niveau.
  const observedDomains = metrics.domains.filter((domain): domain is DomainScore & { score: number } => domain.sampleSize > 0 && domain.score !== null && domain.key !== 'consistency')
  // Motifs réellement observés, les faiblesses d'abord (récurrentes, puis isolées), puis par nombre d'occasions manquées.
  const evidenceRank = { recurring: 0, isolated: 1, insufficient: 2 } as const
  const tactical = useMemo(() => computeTacticalRatings(loadTrainingAttempts()), [])
  // Estimation du niveau réel : parties notées de la cadence affichée + parties contre les bots.
  const cadenceRating = cadence === 'rapid' ? (profile?.rapid ?? null) : cadence === 'blitz' ? (profile?.blitz ?? null) : (profile?.bullet ?? null)
  const realLevel = useMemo(
    () => estimateRealLevel({ games, botGames: loadBotGames(), chesscomRapid: cadenceRating }),
    [games, cadenceRating],
  )
  // Tendances descriptives : fréquence des échecs/prises et pertes de chances de gain observées.
  const styleProfile = useMemo(() => detectPlayerStyle(games), [games])
  const pawnStructure = useMemo(() => summarizePawnStructure(recent), [recent])
  const tacticName = (theme: string) => getSkillTheme(theme)?.label[s.lang] ?? PUZZLE_THEMES.find((item) => item.angle === theme)?.[s.lang] ?? theme
  const tacticRows = metrics.skillDiagnostics
    .filter((item) => item.themeId !== 'hanging-piece')
    .sort((a, b) => evidenceRank[a.evidence] - evidenceRank[b.evidence] || b.missed - a.missed || b.opportunities - a.opportunities)
  const translate = (key: string) => t(key as MsgKey)
  const focusLabel = (focus: (typeof plan)[number]) => s.lang === 'fr'
    ? focus.kind === 'target' ? 'À vérifier' : focus.kind === 'consolidate' ? 'Consolider' : 'Suivre'
    : focus.kind === 'target' ? 'Review' : focus.kind === 'consolidate' ? 'Consolidate' : 'Track'
  const focusReason = (focus: (typeof plan)[number]) => s.lang === 'fr'
    ? focus.reason
    : focus.kind === 'target'
      ? 'A recent decline appeared across two comparable periods; review it before treating it as a weakness.'
      : focus.kind === 'consolidate'
        ? 'The measure is improving; consolidate it and check that the trend continues.'
        : 'The measure is stable; keep tracking it without treating it as a proven strength.'
  const moveLabel = (ply: number, san: string) => `${Math.floor(ply / 2) + 1}${ply % 2 ? '...' : '.'} ${san}`

  if (games.length === 0) {
    return (
      <main className="page">
        <h1 style={{ fontSize: 36 }}>{t('nav.bilan')}</h1>
        <p className="muted">{t('bilan.empty')}</p>
        <span className="seg" role="group" aria-label={t('bilan.cadence')}>
          {(['rapid', 'blitz', 'bullet'] as TimeClass[]).map((tc) => (
            <button key={tc} aria-pressed={cadence === tc} onClick={() => setCadence(tc)} style={{ padding: '6px 12px' }}>
              {t(`rating.${tc}` as MsgKey)}
            </button>
          ))}
        </span>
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
      value: series.length ? String(series[series.length - 1].rating) : '—',
      sub: series.length >= 2 ? `${series[series.length - 1].rating - series[0].rating >= 0 ? '+' : ''}${series[series.length - 1].rating - series[0].rating} ${t('bilan.stat.ratingSpan')}` : t('bilan.stat.needMore'),
    },
    {
      label: 'bilan.stat.accuracy',
      value: metrics.accuracy !== null && Number.isFinite(metrics.accuracy) ? `${metrics.accuracy} %` : '—',
      sub: t('bilan.stat.accuracySub'),
    },
    {
      label: 'bilan.stat.opponentAccuracy',
      value: metrics.opponentAccuracy !== null && Number.isFinite(metrics.opponentAccuracy) ? `${metrics.opponentAccuracy} %` : '—',
      sub: t('bilan.stat.opponentAccuracySub'),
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
          <Link className="btn ghost" to="/stats">{t('import.viewStats')}</Link>
          <span className="sample-note">
            {t('bilan.gamesNote').replace('{n}', String(games.length))}
          </span>
          <span className="seg" role="group" aria-label={t('bilan.cadence')}>
            {(['rapid', 'blitz', 'bullet'] as TimeClass[]).map((tc) => (
              <button key={tc} aria-pressed={cadence === tc} onClick={() => setCadence(tc)} style={{ padding: '6px 12px' }}>
                {t(`rating.${tc}` as MsgKey)}
              </button>
            ))}
          </span>
          <Link className="btn ghost" to="/">
            {t('bilan.changePseudo')}
          </Link>
        </div>
      </section>

      <FocusCard games={recent} lang={s.lang} />

      {realLevel.estimate !== null && (
        <section className="card" style={{ padding: '20px 22px' }}>
          <span className="overline">{t('level.card.overline')}</span>
          <h2 style={{ margin: '4px 0 2px', font: "700 24px/1.2 'Space Grotesk', sans-serif" }}>
            {t('level.card.title')}
          </h2>
          <p style={{ margin: 0, fontSize: 30, fontWeight: 700 }}>
            ≈ {realLevel.estimate}
            <span className="muted" style={{ fontSize: 16, fontWeight: 400 }}> ± {realLevel.margin}</span>
          </p>
          {realLevel.gap !== null && (
            <p className="muted" style={{ margin: '4px 0 0', fontSize: 15 }}>
              {realLevel.gap > 40
                ? t('level.card.gapAbove').replace('{n}', String(realLevel.gap))
                : realLevel.gap < -40
                  ? t('level.card.gapBelow').replace('{n}', String(Math.abs(realLevel.gap)))
                  : t('level.card.gapEven')}
            </p>
          )}
          <p className="muted" style={{ margin: '10px 0 8px', fontSize: 14 }}>
            {t('level.card.about')}
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {realLevel.sources.filter((source) => source.value !== null).map((source) => (
              <span key={source.key} className="chip">
                {t(`level.source.${source.key}` as MsgKey)} · {source.samples} · ≈ {source.value}
              </span>
            ))}
          </div>
          {realLevel.confidence !== 'solid' && (
            <p className="muted" style={{ margin: '10px 0 0', fontSize: 13 }}>
              {t('level.card.provisional')}
            </p>
          )}
          <Link className="navlink" to="/statistiques" style={{ fontSize: 14, marginTop: 8 }}>
            {t('level.card.how')}
          </Link>
        </section>
      )}

      {styleProfile.sufficient && (
        <section className="card" style={{ padding: '20px 22px' }}>
          <span className="overline">{t('style.card.overline')}</span>
          <h2 style={{ margin: '4px 0 2px', font: "700 24px/1.2 'Space Grotesk', sans-serif" }}>
            {t('style.card.title')}
          </h2>
          <p className="muted" style={{ margin: '10px 0 8px', fontSize: 14 }}>
            {t('style.card.measures')
              .replace('{checks}', fmtPct(styleProfile.features.checkRate))
              .replace('{captures}', fmtPct(styleProfile.features.captureRate))
              .replace('{loss}', styleProfile.features.averageWinChanceLoss === null ? '—' : styleProfile.features.averageWinChanceLoss.toFixed(1).replace('.', ','))
              .replace('{coverage}', `${styleProfile.engineDecisions}/${styleProfile.decisions}`)}
          </p>
          <p className="muted" style={{ margin: 0, fontSize: 14 }}>
            {t('style.card.about')}
          </p>
          <p className="muted" style={{ margin: '8px 0 0', fontSize: 14 }}>
            {s.lang === 'fr'
              ? `En position favorable (≥70 % avant ton coup) : ${styleProfile.advantageDrops}/${styleProfile.advantageDecisions} décisions ont fait perdre au moins 10 points de chances de gain. Taux moyen par partie : ${styleProfile.features.advantageDropRate === null ? '—' : Math.round(styleProfile.features.advantageDropRate * 100) + ' %'} sur ${styleProfile.advantageGames} partie(s).`
              : `In favorable positions (≥70% before your move): ${styleProfile.advantageDrops}/${styleProfile.advantageDecisions} decisions lost at least 10 win-chance points. Average rate per game: ${styleProfile.features.advantageDropRate === null ? '—' : Math.round(styleProfile.features.advantageDropRate * 100) + '%'} across ${styleProfile.advantageGames} game(s).`}
          </p>
          <p className="muted" style={{ margin: '8px 0 0', fontSize: 12 }}>
            {s.lang === 'fr'
              ? `${styleProfile.games} parties exploitables · ${styleProfile.decisions} décisions observées. Les mesures moteur ne couvrent que ${styleProfile.engineDecisions} décisions.`
              : `${styleProfile.games} usable games · ${styleProfile.decisions} observed decisions. Engine measures cover only ${styleProfile.engineDecisions} decisions.`}
          </p>
          <Link className="navlink" to="/statistiques" style={{ fontSize: 14, marginTop: 8 }}>
            {t('statsGuide.title')}
          </Link>
        </section>
      )}

      <section className="stat-row">
        {statCards.map((c) => (
          <div key={c.label} className="stat">
            <span className="stat-label">{t(c.label)}</span>
            <span className="stat-value">{c.value}</span>
            <span className="stat-sub">{c.sub}</span>
          </div>
        ))}
      </section>

      <TimeCard games={recent} lang={s.lang} />

      <section className="card" aria-labelledby="analysis-coverage-title">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <h2 id="analysis-coverage-title" className="section-title">{t('bilan.coverage.title')}</h2>
          <span className="muted" style={{ fontSize: 14 }}>{t('bilan.coverage.sub')}</span>
        </div>
        <div className="ranking" style={{ marginTop: 14 }}>
          <div className="ranking-row">
            <span className="ranking-name">{t('bilan.coverage.games')}</span>
            <span className="mono strong">{metrics.analysisCoverage.gamesWithPlayerMoves}/{metrics.analysisCoverage.games}</span>
            <span className="muted" style={{ gridColumn: '1 / -1', fontSize: 12 }}>{t('bilan.coverage.gamesSub')}</span>
          </div>
          <div className="ranking-row">
            <span className="ranking-name">{t('bilan.coverage.evaluations')}</span>
            <span className="mono strong">{metrics.analysisCoverage.evaluatedDecisions}/{metrics.analysisCoverage.expectedDecisions}</span>
            <span className="muted" style={{ gridColumn: '1 / -1', fontSize: 12 }}>
              {t('bilan.coverage.rate').replace('{n}', fmtPct(metrics.analysisCoverage.evaluationCoverage))}
            </span>
          </div>
          <div className="ranking-row">
            <span className="ranking-name">{t('bilan.coverage.engine')}</span>
            <span className="mono strong">{metrics.analysisCoverage.engineDecisions}</span>
            <span className="muted" style={{ gridColumn: '1 / -1', fontSize: 12 }}>{t('bilan.coverage.engineSub')}</span>
          </div>
          <div className="ranking-row">
            <span className="ranking-name">{t('bilan.coverage.depth')}</span>
            <span className="mono strong">{fmtPct(metrics.analysisCoverage.depthCoverage)}</span>
            <span className="muted" style={{ gridColumn: '1 / -1', fontSize: 12 }}>
              {t('bilan.coverage.depthSub')
                .replace('{n}', String(metrics.analysisCoverage.decisionsWithDepth))
                .replace('{avg}', metrics.analysisCoverage.averageDepth === null ? '—' : metrics.analysisCoverage.averageDepth.toFixed(1))
                .replace('{min}', String(metrics.analysisCoverage.minDepth ?? '—'))
                .replace('{max}', String(metrics.analysisCoverage.maxDepth ?? '—'))}
            </span>
          </div>
          <div className="ranking-row">
            <span className="ranking-name">{t('bilan.coverage.engineBuild')}</span>
            <span className="mono strong">{metrics.analysisCoverage.engineKinds.wasm} WASM · {metrics.analysisCoverage.engineKinds.asm} ASM</span>
            <span className="muted" style={{ gridColumn: '1 / -1', fontSize: 12 }}>
              {t('bilan.coverage.engineBuildSub')
                .replace('{unknown}', String(metrics.analysisCoverage.engineKinds.unknown))
                .replace('{names}', metrics.analysisCoverage.engineNames.length
                  ? metrics.analysisCoverage.engineNames.map((item) => `${item.name} ×${item.games}`).join(' · ')
                  : '—')}
            </span>
          </div>
          <div className="ranking-row">
            <span className="ranking-name">{t('bilan.coverage.profile')}</span>
            <span className="mono strong">{metrics.analysisCoverage.analysisProfiles.map((item) => `${item.id} ×${item.games}`).join(' · ') || '—'}</span>
            <span className="muted" style={{ gridColumn: '1 / -1', fontSize: 12 }}>
              {t('bilan.coverage.profileSub').replace('{unknown}', String(metrics.analysisCoverage.unknownProfileGames))}
            </span>
          </div>
        </div>
      </section>

      <section className="card" aria-labelledby="decision-quality-v2-title">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <h2 id="decision-quality-v2-title" className="section-title">
            {s.lang === 'fr' ? 'Qualité des décisions · V2' : 'Decision quality · V2'}
          </h2>
          <span className="muted" style={{ fontSize: 13 }}>
            {s.lang === 'fr'
              ? 'Mesures descriptives sur les parties récentes. Chaque partie pèse autant dans la perte moyenne ; les erreurs sont rapportées aux décisions évaluées.'
              : 'Descriptive measures from recent games. Each game has equal weight in mean loss; errors are rates per evaluated decision.'}
          </span>
        </div>
        <div className="ranking" style={{ marginTop: 14 }}>
          <div className="ranking-row">
            <span className="ranking-name">{s.lang === 'fr' ? 'Perte moyenne de chances de gain' : 'Mean win-chance loss'}</span>
            <span className="mono strong">
              {metrics.decisionQuality.meanGameLossWp === null ? '—' : metrics.decisionQuality.meanGameLossWp.toFixed(1).replace('.', s.lang === 'fr' ? ',' : '.') + ' pts'}
            </span>
            <span className="muted" style={{ gridColumn: '1 / -1', fontSize: 12 }}>
              {s.lang === 'fr' ? 'Médiane par partie : ' : 'Median per game: '}
              {metrics.decisionQuality.medianGameLossWp === null ? '—' : metrics.decisionQuality.medianGameLossWp.toFixed(1).replace('.', s.lang === 'fr' ? ',' : '.') + ' pts'}
              {' · '}{metrics.decisionQuality.meanGameLossWpInterval
                ? `IC 95 % [${metrics.decisionQuality.meanGameLossWpInterval.lower.toFixed(1)} ; ${metrics.decisionQuality.meanGameLossWpInterval.upper.toFixed(1)}] · ${metrics.decisionQuality.meanGameLossWpInterval.games} ${s.lang === 'fr' ? 'parties' : 'games'}`
                : (s.lang === 'fr' ? 'IC 95 % indisponible (< 20 parties exploitables)' : '95% CI unavailable (< 20 usable games)')}
            </span>
          </div>
          <div className="ranking-row">
            <span className="ranking-name">{s.lang === 'fr' ? 'Couverture des évaluations' : 'Evaluation coverage'}</span>
            <span className="mono strong">{metrics.decisionQuality.evaluatedDecisions}/{metrics.decisionQuality.expectedDecisions}</span>
            <span className="muted" style={{ gridColumn: '1 / -1', fontSize: 12 }}>
              {metrics.decisionQuality.evaluationCoverage === null ? '—' : Math.round(metrics.decisionQuality.evaluationCoverage * 100) + ' %'}
              {' · '}{metrics.decisionQuality.gamesWithEvaluations}/{metrics.decisionQuality.games}
              {s.lang === 'fr' ? ' parties avec évaluations' : ' games with evaluations'}
            </span>
          </div>
          {([
            ['blunders', s.lang === 'fr' ? 'Gaffes / 100 décisions' : 'Blunders / 100 decisions', metrics.decisionQuality.blunders, metrics.decisionQuality.blundersPer100Decisions, metrics.decisionQuality.blundersPer100DecisionsInterval],
            ['mistakes', s.lang === 'fr' ? 'Erreurs / 100 décisions' : 'Mistakes / 100 decisions', metrics.decisionQuality.mistakes, metrics.decisionQuality.mistakesPer100Decisions, metrics.decisionQuality.mistakesPer100DecisionsInterval],
            ['inaccuracies', s.lang === 'fr' ? 'Imprécisions / 100 décisions' : 'Inaccuracies / 100 decisions', metrics.decisionQuality.inaccuracies, metrics.decisionQuality.inaccuraciesPer100Decisions, metrics.decisionQuality.inaccuraciesPer100DecisionsInterval],
          ] as const).map(([key, label, count, rate, interval]) => (
            <div className="ranking-row" key={key}>
              <span className="ranking-name">{label}</span>
              <span className="mono strong">{rate === null ? '—' : rate.toFixed(1).replace('.', s.lang === 'fr' ? ',' : '.')}</span>
              <span className="muted" style={{ gridColumn: '1 / -1', fontSize: 12 }}>
                {count} {s.lang === 'fr' ? 'observée(s)' : 'observed'}
                {' · '}{interval
                  ? `IC 95 % [${interval.lower.toFixed(1)} ; ${interval.upper.toFixed(1)}] · ${interval.games} ${s.lang === 'fr' ? 'parties' : 'games'}`
                  : (s.lang === 'fr' ? 'IC 95 % indisponible (< 20 parties exploitables)' : '95% CI unavailable (< 20 usable games)')}
              </span>
            </div>
          ))}
        </div>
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
              {focusReason(priority)}
            </p>
            {priorityExample && (
              <p style={{ margin: 0, fontSize: 15 }}>
                {t('bilan.priority.example')
                  .replace('{opp}', priorityExample.opponent)
                  .replace('{move}', moveLabel(priorityExample.ply, priorityExample.san))
                  .replace('{best}', priorityExample.bestSan ?? '—')}
              </p>
            )}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <Link className="btn block" to="/exercices">
                {t('bilan.priority.trainIt')}
              </Link>
              <Link className="navlink center" to={priorityExample ? `/parties/${encodeURIComponent(priorityExample.gameId)}` : '/parties'}>
                {priorityExample ? t('bilan.priority.reviewMove') : t('bilan.priority.seeGame')}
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
          valueLabel={(d) => String(d.score)}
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
              declining: s.lang === 'fr' ? 'Mesure en recul' : 'Measure declining',
              progressing: s.lang === 'fr' ? 'Mesure en progression' : 'Measure improving',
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
                {focusLabel(focus)}{' · '}{focusReason(focus)}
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
        <p style={{ margin: '12px 0 0', fontSize: 14 }}>
          {comparison.games >= MIN_COMPARE_GAMES
            ? t('bilan.versus.intro').replace('{n}', String(comparison.games))
            : t('bilan.versus.wait').replace('{n}', String(comparison.games)).replace('{min}', String(MIN_COMPARE_GAMES))}
        </p>
        <div className="ranking" style={{ marginTop: 14 }}>
          {observedDomains
            .map((d) => {
              const width = Math.max(0, Math.min(100, d.score))
              return (
                <div key={d.key} className="ranking-row">
                  <span className="ranking-name">{t(`domain.${d.key}` as MsgKey)}</span>
                  <span className="mono strong">{d.score}<span className="muted"> / 100</span></span>
                  <div className="ranking-bar">
                    <div style={{ height: '100%', width: `${width}%`, background: 'var(--accent)', borderRadius: 99 }} />
                  </div>
                  <DomainVersus item={comparisonFor(comparison.domains, d.key)} />
                  <span className="muted" style={{ gridColumn: '1 / -1', fontSize: 13 }}>
                    {t(`domainDetail.${d.key}` as MsgKey)}
                  </span>
                  <span className="muted" style={{ gridColumn: '1 / -1', fontSize: 12 }}>
                    {t(`bilan.skills.sample.${d.key}` as MsgKey).replace('{n}', String(d.sampleSize))} · {t(d.sampleSize < 10 ? 'bilan.skills.lowSample' : d.sampleSize < 30 ? 'bilan.skills.mediumSample' : 'bilan.skills.highSample')}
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
                ? 'Pas encore assez de parties comparables pour proposer des axes fiables. Tempo préfère attendre plutôt que d’inventer une faiblesse.'
                : 'There are not enough comparable games to suggest reliable training areas yet. Tempo would rather wait than invent a weakness.'}
            </p>
          ) : plan.map((d, i) => (
            <div key={d.key} className="card plan-card">
              <div className="plan-head">
                <span className="overline">{t('bilan.plan.priority').replace('{n}', String(i + 1))}</span>
                <span className="mono strong">{focusLabel(d)}</span>
              </div>
              <h3 className="plan-title">{t(`domain.${d.key}` as MsgKey)}</h3>
              <p className="muted" style={{ margin: 0, fontSize: 15 }}>
                {focusReason(d)}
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

      <section className="card">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <h2 className="section-title">{s.lang === 'fr' ? 'Structure de pions observée' : 'Observed pawn structure'}</h2>
          <span className="muted" style={{ fontSize: 14 }}>
            {s.lang === 'fr'
              ? `Repères descriptifs sur ${pawnStructure.sampledPositions} positions échantillonnées dans ${pawnStructure.gamesObserved} parties analysées. Ils ne classent pas une structure comme bonne ou mauvaise.`
              : `Descriptive signals from ${pawnStructure.sampledPositions} sampled positions across ${pawnStructure.gamesObserved} analyzed games. These do not label a structure as good or bad.`}
          </span>
        </div>
        {pawnStructure.sampledPositions === 0 ? (
          <p className="muted" style={{ marginBottom: 0 }}>
            {s.lang === 'fr' ? 'Aucune position avec FEN exploitable pour le moment.' : 'No usable FEN positions yet.'}
          </p>
        ) : (
          <div className="ranking" style={{ marginTop: 14 }}>
            {[
              {
                key: 'doubled',
                label: s.lang === 'fr' ? 'Pions doublés' : 'Doubled pawns',
                games: pawnStructure.gamesWithDoubledPawns,
                average: pawnStructure.averageDoubledFiles,
                unit: s.lang === 'fr' ? 'file(s) en moyenne' : 'files on average',
              },
              {
                key: 'isolated',
                label: s.lang === 'fr' ? 'Pions isolés' : 'Isolated pawns',
                games: pawnStructure.gamesWithIsolatedPawns,
                average: pawnStructure.averageIsolatedPawns,
                unit: s.lang === 'fr' ? 'pion(s) en moyenne' : 'pawns on average',
              },
              {
                key: 'passed',
                label: s.lang === 'fr' ? 'Pions passés' : 'Passed pawns',
                games: pawnStructure.gamesWithPassedPawns,
                average: pawnStructure.averagePassedPawns,
                unit: s.lang === 'fr' ? 'pion(s) en moyenne' : 'pawns on average',
              },
            ].map((item) => (
              <div key={item.key} className="ranking-row">
                <span className="ranking-name">{item.label}</span>
                <span className="mono strong">{item.games}/{pawnStructure.gamesObserved}</span>
                <span className="muted" style={{ gridColumn: '1 / -1', fontSize: 12 }}>
                  {item.average === null ? '—' : item.average.toFixed(1)} {item.unit} · {s.lang === 'fr' ? 'parties avec au moins une occurrence' : 'games with at least one occurrence'}
                </span>
              </div>
            ))}
          </div>
        )}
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
                <span className="muted" style={{ fontSize: 12 }}>
                  {s.lang === 'fr'
                    ? `Couverture : ${row.gamesObserved} partie(s) · motif observé dans ${row.gamesWithOpportunities} partie(s) · manqué dans ${row.gamesWithMisses} partie(s)`
                    : `Coverage: ${row.gamesObserved} analyzed game(s) · pattern seen in ${row.gamesWithOpportunities} game(s) · missed in ${row.gamesWithMisses} game(s)`}
                </span>
                <span className={`pill tactic-pill ${row.evidence}`}>
                  {t(row.evidence === 'recurring' ? 'bilan.tactics.recurring' : row.evidence === 'isolated' ? 'bilan.tactics.isolated' : 'bilan.tactics.ok')}
                </span>
                {LICHESS_ANGLE[row.themeId] && (
                  <Link className="navlink" to={`/puzzles?theme=${LICHESS_ANGLE[row.themeId]}`}>
                    {t('bilan.tactics.train')}
                  </Link>
                )}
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

      </main>
  )
}
