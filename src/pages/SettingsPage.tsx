import { useSettings } from '../SettingsProvider'
import type { Theme, Tone } from '../settings'

const themes: Theme[] = ['auto', 'light', 'dark']
const tones: Tone[] = ['kind', 'direct', 'tech', 'friend']

export function SettingsPage() {
  const { s, set, t } = useSettings()

  return (
    <main className="page" style={{ maxWidth: 800 }}>
      <h1 style={{ fontSize: 36 }}>{t('settings.title')}</h1>

      <section className="card row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <h2 style={{ fontSize: 18 }}>{t('settings.lang')}</h2>
        <span className="seg">
          {(['fr', 'en'] as const).map((lang) => (
            <button
              key={lang}
              aria-pressed={s.lang === lang}
              onClick={() => set({ lang })}
              style={{ padding: '8px 18px' }}
            >
              {lang === 'fr' ? 'Français' : 'English'}
            </button>
          ))}
        </span>
      </section>

      <section className="card row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <h2 style={{ fontSize: 18 }}>{t('settings.theme')}</h2>
        <span className="seg">
          {themes.map((theme) => (
            <button
              key={theme}
              aria-pressed={s.theme === theme}
              onClick={() => set({ theme })}
              style={{ padding: '8px 18px' }}
            >
              {t(`theme.${theme}`)}
            </button>
          ))}
        </span>
      </section>

      <section className="card">
        <h2 style={{ fontSize: 18, marginBottom: 14 }}>{t('settings.tone')}</h2>
        <div className="row" style={{ gap: 10 }}>
          {tones.map((tone) => (
            <button
              key={tone}
              aria-pressed={s.tone === tone}
              onClick={() => set({ tone })}
              className="btn ghost"
              style={{
                borderColor: s.tone === tone ? 'var(--accent)' : undefined,
                background: s.tone === tone ? 'var(--raised)' : undefined,
              }}
            >
              {t(`tone.${tone}`)}
            </button>
          ))}
        </div>
      </section>

      <section className="card">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 style={{ fontSize: 18 }}>{t('settings.target')}</h2>
          <b style={{ font: '700 24px Space Grotesk' }}>{s.target}</b>
        </div>
        <input
          type="range"
          min={400}
          max={2400}
          step={50}
          value={s.target}
          onChange={(e) => set({ target: +e.target.value })}
          aria-label={t('settings.target')}
          style={{ width: '100%', accentColor: 'var(--accent)' }}
        />
      </section>

      <section className="card row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <h2 style={{ fontSize: 18 }}>{t('settings.account')}</h2>
        <button className="btn ghost" disabled>
          {t('settings.accountSoon')}
        </button>
      </section>

      <section className="card">
        <h2 style={{ fontSize: 18, marginBottom: 12 }}>{t('settings.data')}</h2>
        <button
          className="btn ghost"
          style={{ color: 'var(--bad)', borderColor: 'var(--bad)' }}
          onClick={() => {
            try {
              localStorage.clear()
            } catch {
              // ignore
            }
            location.reload()
          }}
        >
          {t('settings.clear')}
        </button>
      </section>
    </main>
  )
}
