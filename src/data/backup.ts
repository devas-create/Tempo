import { loadGames, GAMES_KEY } from './games'
import { loadTrainingAttempts, TRAINING_KEY, type TrainingAttempt } from './trainingProgress'
import { loadBotGames, BOT_GAMES_KEY, type BotGameRecord } from './botGames'
import { setItemsAndWait } from './storage'
import { isAnalyzedGame } from './gameValidation'
import { defaultSettings, loadSettings, saveSettings, type Settings } from '../settings'
import { loadEndgameFieldReview, ENDGAME_FIELD_REVIEW_KEY } from './endgameFieldReview'
import { isEndgameFieldCandidate, type EndgameFieldCandidate } from '../analysis/endgameFieldReview'

const BACKUP_FORMAT = 'tempo-local-backup'
const BACKUP_VERSION = 1

export interface TempoBackup {
  format: typeof BACKUP_FORMAT
  version: typeof BACKUP_VERSION
  exportedAt: string
  games: ReturnType<typeof loadGames>
  trainingAttempts: TrainingAttempt[]
  botGames?: BotGameRecord[]
  endgameFieldReview?: EndgameFieldCandidate[]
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
    botGames: loadBotGames(),
    endgameFieldReview: loadEndgameFieldReview(),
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
    && (item.domain === undefined || ['opening', 'middlegame', 'endgame', 'tactics', 'antiblunder', 'conversion', 'recovery', 'consistency'].includes(item.domain))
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
  const gamesValid = backup.games.every(isAnalyzedGame)
  const botGames = backup.botGames ?? []
  const endgameFieldReview = backup.endgameFieldReview ?? []
  const botGamesValid = Array.isArray(botGames) && botGames.every((game) => !!game
    && typeof game.id === 'string'
    && typeof game.createdAt === 'number'
    && (game.playerColor === 'white' || game.playerColor === 'black')
    && typeof game.difficulty === 'string'
    && (game.result === 'win' || game.result === 'loss' || game.result === 'draw')
    && typeof game.pgn === 'string'
    && Array.isArray(game.moves)
    && game.moves.every((move) => typeof move === 'string'))
  const fieldReviewValid = Array.isArray(endgameFieldReview) && endgameFieldReview.every(isEndgameFieldCandidate)
  if (!gamesValid || !backup.trainingAttempts.every(isTrainingAttempt) || !botGamesValid || !fieldReviewValid) {
    throw new Error('Certaines données de la sauvegarde sont invalides.')
  }

  const settings = { ...defaultSettings, ...backup.settings }
  const validSettings = (settings.lang === 'fr' || settings.lang === 'en')
    && (settings.theme === 'auto' || settings.theme === 'light' || settings.theme === 'dark')
    && (settings.tone === 'kind' || settings.tone === 'direct' || settings.tone === 'tech' || settings.tone === 'friend')
    && Number.isFinite(settings.target)
    && typeof settings.pseudo === 'string'
    && (settings.board === 'tempo' || settings.board === 'classic' || settings.board === 'walnut' || settings.board === 'wood' || settings.board === 'violet' || settings.board === 'slate' || settings.board === 'onyx')
  if (!validSettings) throw new Error('Les réglages de cette sauvegarde sont invalides.')

  // Keep a snapshot so a settings write failure cannot leave only part of the profile restored.
  const previousGames = loadGames()
  const previousTrainingAttempts = loadTrainingAttempts()
  const previousBotGames = loadBotGames()
  const previousEndgameFieldReview = loadEndgameFieldReview()
  const previousSettings = loadSettings()

  await setItemsAndWait({ [GAMES_KEY]: backup.games, [TRAINING_KEY]: backup.trainingAttempts, [BOT_GAMES_KEY]: botGames, [ENDGAME_FIELD_REVIEW_KEY]: endgameFieldReview })
  saveSettings(settings)
  if (JSON.stringify(loadSettings()) !== JSON.stringify(settings)) {
    try {
      await setItemsAndWait({
        [GAMES_KEY]: previousGames,
        [TRAINING_KEY]: previousTrainingAttempts,
        [BOT_GAMES_KEY]: previousBotGames,
        [ENDGAME_FIELD_REVIEW_KEY]: previousEndgameFieldReview,
      })
      saveSettings(previousSettings)
      if (JSON.stringify(loadSettings()) !== JSON.stringify(previousSettings)) {
        throw new Error('Impossible de confirmer la restauration des anciens réglages.')
      }
    } catch (rollbackError) {
      throw new Error(`La restauration a échoué et le retour arrière doit être vérifié : ${String(rollbackError)}`)
    }
    throw new Error('Les réglages n’ont pas pu être restaurés. Les anciennes données ont été conservées.')
  }
}
