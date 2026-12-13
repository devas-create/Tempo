import { useSettings } from '../SettingsProvider'
import { SoonPage } from '../components/SoonPage'

export function Import() {
  const { t } = useSettings()
  return <SoonPage title={t('import.title')} />
}
