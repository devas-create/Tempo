import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useSettings } from '../SettingsProvider'
import { conceptCategories, concepts, type Concept } from '../data/concepts'
import { loadGames } from '../data/games'
import type { MsgKey } from '../i18n'

const seenInCount = (k: Concept) => {
  if (!k.related?.length) return 0
  return loadGames().filter((g) => g.errors.some((e) => k.related!.includes(e.category))).length
}

export function Concepts() {
  const { s, t } = useSettings()
  const [category, setCategory] = useState<string>('all')
  const catLabel = (c: string) => t(('cat.' + c) as MsgKey)
  const seen = useMemo(() => new Map(concepts.map((k) => [k.slug, seenInCount(k)])), [])

  return (
    <main className="page">
      <div>
        <h1 style={{ fontSize: 36 }}>{t('concepts.title')}</h1>
        <p className="muted" style={{ maxWidth: 680 }}>{t('concepts.sub')}</p>
      </div>
      <div className="row" style={{ gap: 8 }}>
        {conceptCategories.map((c) => (
          <button
            key={c}
            aria-pressed={c === category}
            onClick={() => setCategory(c)}
            className={'btn ' + (c === category ? '' : 'ghost')}
            style={{ borderRadius: 99, padding: '8px 16px', fontSize: 14 }}
          >
            {catLabel(c)}
          </button>
        ))}
      </div>
      <div className="grid3">
        {concepts
          .filter((k) => category === 'all' || k.cat === category)
          .map((k) => (
            <div key={k.slug} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <span className="pill">{catLabel(k.cat)}</span>
              <h2 style={{ fontSize: 21 }}>{k.name[s.lang]}</h2>
              <p className="muted" style={{ margin: 0, fontSize: 15 }}>{k.desc[s.lang]}</p>
              {(seen.get(k.slug) ?? 0) > 0 && (
                <span className="muted" style={{ fontSize: 13, fontWeight: 600, color: 'var(--accent)' }}>
                  {t('concepts.seenIn').replace('{n}', String(seen.get(k.slug)))}
                </span>
              )}
              {k.page ? (
                <Link to={`/concepts/${k.slug}`} style={{ marginTop: 'auto', fontWeight: 600, color: 'var(--accent)', fontSize: 14 }}>
                  {t('concepts.read')}
                </Link>
              ) : (
                <span className="muted" style={{ fontSize: 14, marginTop: 'auto' }}>{t('concepts.soon')}</span>
              )}
            </div>
          ))}
      </div>
    </main>
  )
}
