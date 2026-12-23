import { useSettings } from '../SettingsProvider'

export function SoonPage({ title }: { title: string }) {
  const { t } = useSettings()
  return (
    <main className="page">
      <h1 style={{ fontSize: 36 }}>{title}</h1>
      <p className="muted">{t('soon')}</p>
    </main>
  )
}
