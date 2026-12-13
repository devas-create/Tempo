import { useSettings } from '../SettingsProvider'
import { SoonPage } from '../components/SoonPage'

export function Parties() {
  const { t } = useSettings()
  return <SoonPage title={t('nav.games')} />
}
