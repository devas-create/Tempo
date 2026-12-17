import { loadGames, GAMES_KEY } from './games'
import { loadTrainingAttempts, TRAINING_KEY, type TrainingAttempt } from './trainingProgress'
import { getItem, setItemAndWait } from './storage'
import { defaultSettings, loadSettings, saveSettings, type Settings } from '../settings'

const BACKUP_FORMAT = 'tempo-local-backup'
const BACKUP_VERSION = 1

export interface TempoBackup {
  format: typeof BACKUP_FORMAT
  version: typeof BACKUP_VERSION
  exportedAt: string
  games: ReturnType<typeof loadGames>
  trainingAttempts: TrainingAttempt[]
  settings: Settings
}

/** Exporte les données personnelles nécessaires pour déplacer un profil vers un autre appareil. */
export function createBackup(): TempoBackup {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    games: loadGames(),
    trainingAttempts: loadTrainingAttempts(),
    settings: loadSettings(),
  }
}

function isTrainingAttempt(value: unknown): value is TrainingAttempt {
  if (!value || typeof value !== 'object') return false
  const item = value as Partial<TrainingAttempt>
  return typeof item.id === 'string'
    && typeof item.exerciseId === 'string'
    && typeof item.theme === 'string'
    && (item.outcome === 'independent' || item.outcome === 'assisted' || item.outcome === 'solution')
    && typeof item.hintUsed === 'boolean'
    && typeof item.completedAt === 'number'
    && Number.isFinite(item.completedAt)
}

/** Restaure un export Tempo après validation, en remplaçant les données locales correspondantes. */
export async function restoreBackup(value: unknown): Promise<void> {
  if (!value || typeof value !== 'object') throw new Error('Fichier de sauvegarde invalide.')
  const backup = value as Partial<TempoBackup>
  if (backup.format !== BACKUP_FORMAT || backup.version !== BACKUP_VERSION) {
    throw new Error('Format de sauvegarde Tempo non reconnu ou version incompatible.')
  }
  if (!Array.isArray(backup.games) || !Array.isArray(backup.trainingAttempts) || !backup.settings || typeof backup.settings !== 'object') {
    throw new Error('La sauvegarde ne contient pas toutes les données attendues.')
  }
  const gamesValid = backup.games.every((game) => !!game && typeof game.id === 'string'
    && typeof game.date === 'string' && Array.isArray(game.errors))
  if (!gamesValid || !backup.trainingAttempts.every(isTrainingAttempt)) {
    throw new Error('Certaines données de la sauvegarde sont invalides.')
  }

  await setItemAndWait(GAMES_KEY, backup.games)
  await setItemAndWait(TRAINING_KEY, backup.trainingAttempts)
  const settings = { ...defaultSettings, ...backup.settings }
  saveSettings(settings)
  if (JSON.stringify(loadSettings()) !== JSON.stringify(settings)) {
    throw new Error('Les réglages n’ont pas pu être restaurés.')
  }
}

export function hasLocalPlayerData(): boolean {
  return loadGames().length > 0 || loadTrainingAttempts().length > 0 || getItem(GAMES_KEY) !== undefined
}
