import { useSettings } from '../SettingsProvider'
import { SoonPage } from '../components/SoonPage'

export function Bilan() {
  const { t } = useSettings()
  return <SoonPage title={t('nav.bilan')} />
}
