import { useSettings } from '../SettingsProvider'
import { SoonPage } from '../components/SoonPage'

export function Exercices() {
  const { t } = useSettings()
  return <SoonPage title={t('nav.train')} />
}
