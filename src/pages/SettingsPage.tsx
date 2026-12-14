import { useSettings } from '../SettingsProvider'
import { coachLine } from '../coach'
import { boardThemes, type BoardTheme, type Theme, type Tone } from '../settings'
import type { MsgKey } from '../i18n'

const themes: Theme[] = ['auto', 'light', 'dark']
const tones: Tone[] = ['kind', 'direct', 'tech', 'friend']
const boardList: BoardTheme[] = ['classic', 'emerald', 'walnut', 'slate']

export function SettingsPage() {
  const { s, set, t } = useSettings()

  return (
    <main className="page" style={{ maxWidth: 800 }}>
      <h1 style={{ fontSize: 36, marginBottom: 8 }}>{t('settings.title')}</h1>

      <section className="card row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <h2 style={{ fontSize: 18 }}>{t('settings.lang')}</h2>
          <span className="muted" style={{ fontSize: 14 }}>{t('settings.langSub')}</span>
        </div>
        <span className="seg">
          {(['fr', 'en'] as const).map((lang) => (
            <button key={lang} aria-pressed={s.lang === lang} onClick={() => set({ lang })} style={{ padding: '8px 18px' }}>
              {lang === 'fr' ? 'Français' : 'English'}
            </button>
          ))}
        </span>
      </section>

      <section className="card row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <h2 style={{ fontSize: 18 }}>{t('settings.theme')}</h2>
          <span className="muted" style={{ fontSize: 14 }}>{t('settings.themeSub')}</span>
        </div>
        <span className="seg">
          {themes.map((theme) => (
            <button key={theme} aria-pressed={s.theme === theme} onClick={() => set({ theme })} style={{ padding: '8px 18px' }}>
              {t(`theme.${theme}`)}
            </button>
          ))}
        </span>
      </section>

      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <h2 style={{ fontSize: 18 }}>{t('settings.board')}</h2>
          <span className="muted" style={{ fontSize: 14 }}>{t('settings.boardSub')}</span>
        </div>
        <div className="row" style={{ gap: 12 }}>
          {boardList.map((bt) => {
            const c = boardThemes[bt]
            const active = s.board === bt
            return (
              <button
                key={bt}
                aria-pressed={active}
                onClick={() => set({ board: bt })}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 8,
                  padding: 10,
                  borderRadius: 12,
                  cursor: 'pointer',
                  font: 'inherit',
                  color: 'var(--ink)',
                  background: active ? 'var(--raised)' : 'transparent',
                  border: `1px solid ${active ? 'var(--accent)' : 'var(--line)'}`,
                }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(4, 12px)',
                    gridTemplateRows: 'repeat(4, 12px)',
                    borderRadius: 8,
                    overflow: 'hidden',
                    border: '1px solid var(--line)',
                  }}
                >
                  {[0, 1, 2, 3].flatMap((r) =>
                    [0, 1, 2, 3].map((col) => (
                      <span key={`${r}-${col}`} style={{ background: (r + col) % 2 ? c.dark : c.light }} />
                    )),
                  )}
                </span>
                <span style={{ fontSize: 13, fontWeight: 600 }}>{t(`board.${bt}` as MsgKey)}</span>
              </button>
            )
          })}
        </div>
      </section>

      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <h2 style={{ fontSize: 18 }}>{t('settings.tone')}</h2>
          <span className="muted" style={{ fontSize: 14 }}>{t('settings.toneSub')}</span>
        </div>
        <div className="row" style={{ gap: 12 }}>
          {tones.map((tone) => (
            <button key={tone} aria-pressed={s.tone === tone} onClick={() => set({ tone })} style={{
              flex: '1 1 220px', minWidth: 0, textAlign: 'left', display: 'flex', flexDirection: 'column',
              gap: 8, padding: 16, borderRadius: 12, cursor: 'pointer', font: 'inherit', color: 'var(--ink)',
              border: `1px solid ${s.tone === tone ? 'var(--accent)' : 'var(--line)'}`,
              background: s.tone === tone ? 'var(--raised)' : 'transparent',
            }}>
              <span style={{ fontWeight: 600, fontSize: 15 }}>{t(`tone.${tone}`)}</span>
              <span className="muted" style={{ fontSize: 14 }}>
                {coachLine(s.lang, tone, { category: 'blunder', played: 'Dxf7', best: 'Td1', lossPct: 19 })}
              </span>
            </button>
          ))}
        </div>
      </section>

      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
          <h2 style={{ fontSize: 18 }}>{t('settings.target')}</h2>
          <b style={{ font: '700 24px Space Grotesk', fontVariantNumeric: 'tabular-nums' }}>{s.target}</b>
        </div>
        <input type="range" min={400} max={2400} step={50} value={s.target}
          onChange={(e) => set({ target: +e.target.value })} aria-label={t('settings.target')}
          style={{ width: '100%', accentColor: 'var(--accent)' }} />
        <div style={{ display: 'flex', justifyContent: 'space-between', font: "500 12px 'JetBrains Mono', monospace", color: 'var(--muted)' }}>
          <span>400</span><span>1200</span><span>2400</span>
        </div>
        <span className="muted" style={{ fontSize: 14 }}>{t('settings.targetSub')}</span>
      </section>

      <section className="card row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, maxWidth: 460 }}>
          <h2 style={{ fontSize: 18 }}>{t('settings.account')}</h2>
          <span className="muted" style={{ fontSize: 14 }}>{t('settings.accountSub')}</span>
        </div>
        <button className="btn ghost" disabled>{t('settings.accountSoon')}</button>
      </section>

      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <h2 style={{ fontSize: 18 }}>{t('settings.data')}</h2>
          <span className="muted" style={{ fontSize: 14 }}>{t('settings.dataSub')}</span>
        </div>
        <div className="row" style={{ gap: 10 }}>
          <button className="btn ghost" disabled>{t('settings.export')}</button>
          <button className="btn ghost" style={{ color: 'var(--bad)', borderColor: 'var(--bad)' }}
            onClick={() => {
              try {
                // Ne supprimer que les données Tempo, pas celles des autres applications du même site.
                localStorage.removeItem('tempo.games')
                localStorage.removeItem('tempo.settings')
              } catch {
                // ignore
              }
              location.reload()
            }}>
            {t('settings.clear')}
          </button>
        </div>
      </section>
    </main>
  )
}
