import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useSettings } from '../SettingsProvider'
import { coachLine } from '../coach'
import { Board } from '../components/Board'
import { type BoardTheme, type Theme, type Tone } from '../settings'
import type { MsgKey } from '../i18n'
import { getStorageStatus, removeItems, subscribeStorageStatus, type StorageStatus } from '../data/storage'
import { GAMES_KEY } from '../data/games'
import { pauseBackground } from '../analysis/backgroundAnalysis'
import { monthCache } from '../data/monthCache'
import { TRAINING_KEY } from '../data/trainingProgress'
import { BOT_GAMES_KEY } from '../data/botGames'
import { createBackup, restoreBackup } from '../data/backup'

const themes: Theme[] = ['auto', 'light', 'dark']
const tones: Tone[] = ['kind', 'direct', 'tech', 'friend']
const PREVIEW_FEN = 'r1bq1rk1/ppp2ppp/2n2n2/3pp3/1bP1P3/2N2N2/PP1PBPPP/R1BQ1RK1 w - - 0 7'
const boardList: BoardTheme[] = ['tempo', 'classic', 'walnut', 'wood', 'violet', 'slate', 'onyx']

export function SettingsPage() {
  const { s, set, t } = useSettings()
  const backupInput = useRef<HTMLInputElement>(null)
  const [backupMessage, setBackupMessage] = useState('')
  const [storageStatus, setStorageStatus] = useState<StorageStatus>(getStorageStatus)

  useEffect(() => subscribeStorageStatus(setStorageStatus), [])

  const exportBackup = () => {
    const data = JSON.stringify(createBackup(), null, 2)
    const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `tempo-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`
    link.click()
    URL.revokeObjectURL(url)
    setBackupMessage(s.lang === 'fr' ? 'Sauvegarde exportée.' : 'Backup exported.')
  }

  const importBackup = async (file?: File) => {
    if (!file) return
    try {
      const parsed: unknown = JSON.parse(await file.text())
      await restoreBackup(parsed)
      location.reload()
    } catch (error) {
      setBackupMessage(error instanceof Error ? error.message : (s.lang === 'fr' ? 'Impossible de restaurer cette sauvegarde.' : 'Could not restore this backup.'))
    }
  }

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
                <span aria-hidden="true" style={{ width: 104, display: 'block', pointerEvents: 'none' }}>
                  <Board fen={PREVIEW_FEN} theme={bt} compact />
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
          <h2 style={{ fontSize: 18 }}>{t('settings.tablebase')}</h2>
          <span className="muted" style={{ fontSize: 14 }}>{t('settings.tablebaseSub')}</span>
        </div>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
          <input type="checkbox" checked={s.tablebaseOnline} onChange={(e) => set({ tablebaseOnline: e.target.checked })} />
          <span style={{ fontSize: 14 }}>{t('settings.tablebaseEnable')}</span>
        </label>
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
        <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
          <button className="btn ghost" onClick={exportBackup}>{s.lang === 'fr' ? 'Exporter mes données' : 'Export my data'}</button>
          <button className="btn ghost" onClick={() => backupInput.current?.click()}>{s.lang === 'fr' ? 'Restaurer une sauvegarde' : 'Restore a backup'}</button>
          <input ref={backupInput} type="file" accept="application/json,.json" style={{ display: 'none' }} onChange={(event) => { void importBackup(event.target.files?.[0]); event.currentTarget.value = '' }} />
          <button className="btn ghost" style={{ color: 'var(--bad)', borderColor: 'var(--bad)' }}
            onClick={async () => {
              pauseBackground()
              // Ne supprimer que les données Tempo, pas celles des autres applications du même site.
              // Le cache d'archives est retéléchargeable : son échec ne doit pas empêcher l'effacement.
              await monthCache.clear().catch(() => undefined)
              await removeItems([GAMES_KEY, TRAINING_KEY, BOT_GAMES_KEY])
              try {
                localStorage.removeItem('tempo.settings')
              } catch {
                // ignore
              }
              location.reload()
            }}>
            {t('settings.clear')}
          </button>
        </div>
        {backupMessage && <p className="muted" role="status" style={{ margin: 0, fontSize: 14 }}>{backupMessage}</p>}
        {storageStatus.error && (
          <p className="muted" role="status" style={{ margin: 0, fontSize: 13, color: 'var(--bad)' }}>
            {s.lang === 'fr'
              ? storageStatus.error
              : 'Local storage warning: recent changes may not be safely saved. Export a backup as soon as possible.'}
          </p>
        )}
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>{s.lang === 'fr' ? 'La restauration remplace les parties et la progression actuellement présentes sur cet appareil.' : 'Restoring replaces the games and progress currently stored on this device.'}</p>
      </section>
      <Link className="navlink" to="/fiabilite">{s.lang === 'fr' ? 'Mesurer la fiabilité de la détection' : 'Measure detection reliability'}</Link>
    </main>
  )
}
