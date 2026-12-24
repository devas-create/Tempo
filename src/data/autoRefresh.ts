import { getItem, setItemAndWait } from './storage'

export const AUTO_REFRESH_KEY = 'tempo.auto-refresh'
/** Une vérification toutes les six heures suffit : le reste se met à jour à l'import manuel. */
export const AUTO_REFRESH_INTERVAL = 6 * 60 * 60 * 1000
/** Petite dose silencieuse : assez pour rester à jour, assez courte pour passer inaperçue. */
export const AUTO_REFRESH_MAX_GAMES = 3

export function lastAutoCheck(): number {
  const stored = getItem<unknown>(AUTO_REFRESH_KEY)
  return typeof stored === 'number' && Number.isFinite(stored) ? stored : 0
}

export async function markAutoChecked(now = Date.now()): Promise<void> {
  await setItemAndWait(AUTO_REFRESH_KEY, now)
}

export function shouldAutoRefresh(now = Date.now()): boolean {
  return now - lastAutoCheck() >= AUTO_REFRESH_INTERVAL
}
