import { Link, useParams } from 'react-router-dom'
import { useSettings } from '../SettingsProvider'
import { findConcept } from '../data/concepts'
import { Board } from '../components/Board'
import type { MsgKey } from '../i18n'

export function Concept() {
  const { slug } = useParams()
  const { s, t } = useSettings()
  const k = findConcept(slug)
  if (!k || !k.page) {
    return (
      <main className="page">
        <Link className="crumb" to="/concepts">{t('concept.back')}</Link>
        <h1 style={{ fontSize: 36 }}>{k ? k.name[s.lang] : t('concepts.title')}</h1>
        <p className="muted">{t('concepts.soon')}</p>
      </main>
    )
  }
  const p = k.page
  const list = (items: Record<'fr' | 'en', string>[]) => (
    <ul style={{ margin: 0, paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 8 }} className="muted">
      {items.map((x, i) => <li key={i}>{x[s.lang]}</li>)}
    </ul>
  )
  return (
    <main className="page">
      <Link className="crumb" to="/concepts">{t('concept.back')}</Link>
      <section style={{ display: 'flex', flexDirection: 'column', gap: 10, maxWidth: 720 }}>
        <span className="pill">{t(('cat.' + k.cat) as MsgKey)}</span>
        <h1 style={{ fontSize: 40, lineHeight: 1.1 }}>{k.name[s.lang]}</h1>
        <p className="muted" style={{ fontSize: 18, margin: 0 }}>{k.desc[s.lang]}</p>
      </section>
      <section className="row" style={{ gap: 28, alignItems: 'flex-start' }}>
        <div className="card board-card">
          <Board fen={p.fen} flip={p.flip} highlight={p.highlight} arrows={[{ ...p.arrow, color: 'warn' }]} />
          <span className="muted" style={{ fontSize: 14, padding: '0 4px 2px' }}>{p.caption[s.lang]}</span>
        </div>
        <div className="side-col">
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h2 style={{ fontSize: 20 }}>{t('concept.spot')}</h2>
            {list(p.spot)}
          </div>
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h2 style={{ fontSize: 20 }}>{t('concept.escape')}</h2>
            {list(p.escape)}
          </div>
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12, borderColor: 'var(--accent)' }}>
            <h2 style={{ fontSize: 20 }}>{t('concept.rule')}</h2>
            <p style={{ margin: 0, fontWeight: 600, fontSize: 16 }}>{p.rule[s.lang]}</p>
          </div>
          <Link className="btn block" to="/exercices">{t('concept.train')}</Link>
        </div>
      </section>
    </main>
  )
}
