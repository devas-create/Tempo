import { Link } from 'react-router-dom'
import { useSettings } from '../SettingsProvider'
import type { MsgKey } from '../i18n'

const sections: { title: MsgKey; body: MsgKey }[] = [
  { title: 'statsGuide.reading.title', body: 'statsGuide.reading.body' },
  { title: 'statsGuide.noData.title', body: 'statsGuide.noData.body' },
  { title: 'statsGuide.sample.title', body: 'statsGuide.sample.body' },
  { title: 'statsGuide.level.title', body: 'statsGuide.level.body' },
  { title: 'statsGuide.levelSignals.title', body: 'statsGuide.levelSignals.body' },
  { title: 'statsGuide.style.title', body: 'statsGuide.style.body' },
  { title: 'statsGuide.rating.title', body: 'statsGuide.rating.body' },
  { title: 'bilan.stat.accuracy', body: 'statsGuide.accuracy.body' },
  { title: 'bilan.stat.blunders', body: 'statsGuide.blunders.body' },
  { title: 'domain.opening', body: 'statsGuide.opening.body' },
  { title: 'domain.middlegame', body: 'statsGuide.middlegame.body' },
  { title: 'domain.endgame', body: 'statsGuide.endgame.body' },
  { title: 'domain.antiblunder', body: 'statsGuide.antiblunder.body' },
  { title: 'domain.conversion', body: 'statsGuide.conversion.body' },
  { title: 'domain.recovery', body: 'statsGuide.recovery.body' },
  { title: 'domain.consistency', body: 'statsGuide.consistency.body' },
  { title: 'statsGuide.tactics.title', body: 'statsGuide.tactics.body' },
  { title: 'statsGuide.trends.title', body: 'statsGuide.trends.body' },
  { title: 'statsGuide.limits.title', body: 'statsGuide.limits.body' },
]

export function StatisticsGuide() {
  const { t } = useSettings()

  return (
    <main className="page">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <Link className="crumb" to="/bilan">{t('statsGuide.back')}</Link>
        <h1 style={{ fontSize: 32, margin: 0 }}>{t('statsGuide.title')}</h1>
        <p className="muted" style={{ margin: 0, maxWidth: 760 }}>{t('statsGuide.intro')}</p>
      </div>
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div>
          <h2 className="section-title">{t('statsGuide.rating.title')}</h2>
          <p className="muted" style={{ margin: '6px 0 0' }}>{t('statsGuide.rating.body')}</p>
        </div>
        {sections.filter((section) => section.title !== 'statsGuide.rating.title').map((section) => (
          <div key={section.title}>
            <h2 className="section-title">{t(section.title)}</h2>
            <p className="muted" style={{ margin: '6px 0 0', lineHeight: 1.65 }}>{t(section.body)}</p>
          </div>
        ))}
      </section>
      <Link className="btn ghost" to="/bilan">{t('statsGuide.back')}</Link>
    </main>
  )
}
