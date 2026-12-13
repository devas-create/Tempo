import { useState } from 'react'
import { useSettings } from '../SettingsProvider'
import { conceptCategories, concepts } from '../data/concepts'

export function Concepts() {
  const { t } = useSettings()
  const [category, setCategory] = useState<string>('Tous')

  return (
    <main className="page">
      <div>
        <h1 style={{ fontSize: 36 }}>{t('concepts.title')}</h1>
        <p className="muted" style={{ maxWidth: 680 }}>
          {t('concepts.sub')}
        </p>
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
            {c === 'Tous' ? t('concepts.all') : c}
          </button>
        ))}
      </div>
      <div className="grid3">
        {concepts
          .filter((k) => category === 'Tous' || k.c === category)
          .map((k) => (
            <div key={k.n} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <span className="pill">{k.c}</span>
              <h2 style={{ fontSize: 21 }}>{k.n}</h2>
              <p className="muted" style={{ margin: 0, fontSize: 15 }}>
                {k.d}
              </p>
              <span className="muted" style={{ fontSize: 14, marginTop: 'auto' }}>
                {t('concepts.soon')}
              </span>
            </div>
          ))}
      </div>
    </main>
  )
}
