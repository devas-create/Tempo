import { loadGames, GAMES_KEY } from './games'
import { loadTrainingAttempts, TRAINING_KEY, type TrainingAttempt } from './trainingProgress'
import { loadBotGames, BOT_GAMES_KEY, type BotGameRecord } from './botGames'
import { setItemsAndWait } from './storage'
import { defaultSettings, loadSettings, saveSettings, type Settings } from '../settings'

const BACKUP_FORMAT = 'tempo-local-backup'
const BACKUP_VERSION = 1

export interface TempoBackup {
  format: typeof BACKUP_FORMAT
  version: typeof BACKUP_VERSION
  exportedAt: string
  games: ReturnType<typeof loadGames>
  trainingAttempts: TrainingAttempt[]
  botGames?: BotGameRecord[]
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
  const finite = (item: unknown): item is number => typeof item === 'number' && Number.isFinite(item)
  const optionalFinite = (item: unknown): boolean => item === undefined || item === null || finite(item)
  const optionalString = (item: unknown): boolean => item === undefined || typeof item === 'string'
  const validMove = (move: unknown): boolean => {
    if (!move || typeof move !== 'object') return false
    const item = move as Record<string, unknown>
    return Number.isSafeInteger(item.ply) && (item.ply as number) >= 0
      && typeof item.san === 'string' && item.san.length > 0
      && finite(item.beforeCp) && finite(item.afterCp)
      && optionalString(item.fen) && optionalString(item.bestUci)
      && optionalString(item.playedUci) && optionalString(item.secondUci) && optionalFinite(item.secondGapWp)
      && optionalFinite(item.baseSeconds) && optionalFinite(item.clockBefore) && optionalFinite(item.spentSeconds)
      && (item.bestPv === undefined || (Array.isArray(item.bestPv) && item.bestPv.every((uci) => typeof uci === 'string')))
      && optionalFinite(item.bestMate) && optionalFinite(item.afterMate)
      && optionalFinite(item.beforeDepth) && optionalFinite(item.afterDepth)
  }
  const validAnalyzedPly = (move: unknown): boolean => {
    if (!move || typeof move !== 'object') return false
    const item = move as Record<string, unknown>
    return Number.isSafeInteger(item.ply) && (item.ply as number) >= 0
      && (item.color === 'white' || item.color === 'black')
      && typeof item.san === 'string' && typeof item.fen === 'string'
      && finite(item.beforeCp) && finite(item.afterCp)
      && finite(item.lossCp) && finite(item.dropWinPct)
      && (item.category === null || ['blunder', 'mistake', 'inaccuracy'].includes(String(item.category)))
      && optionalString(item.playedUci) && optionalString(item.bestUci)
      && optionalString(item.bestSan)
      && (item.bestPv === undefined || (Array.isArray(item.bestPv) && item.bestPv.every((uci) => typeof uci === 'string')))
      && optionalFinite(item.bestMate) && optionalFinite(item.afterMate)
      && optionalFinite(item.depth)
  }
  const validError = (error: unknown): boolean => {
    if (!error || typeof error !== 'object') return false
    const item = error as Record<string, unknown>
    return Number.isSafeInteger(item.ply) && (item.ply as number) >= 0
      && typeof item.san === 'string' && finite(item.lossCp)
      && ['blunder', 'mistake', 'inaccuracy'].includes(String(item.category))
      && optionalString(item.fen) && optionalString(item.bestUci)
      && optionalString(item.bestSan) && optionalString(item.playedUci)
  }
  const validAnalysisProfile = (profile: unknown): boolean => {
    if (profile === undefined) return true
    if (!profile || typeof profile !== 'object') return false
    const item = profile as Record<string, unknown>
    return typeof item.id === 'string' && item.id.length > 0
      && Number.isSafeInteger(item.baseDepth) && (item.baseDepth as number) > 0
      && Number.isSafeInteger(item.deepDepth) && (item.deepDepth as number) > 0
      && Number.isSafeInteger(item.skillLevel) && (item.skillLevel as number) >= 0
      && Number.isSafeInteger(item.multiPv) && (item.multiPv as number) > 0
      && Number.isSafeInteger(item.deepMaxPositions) && (item.deepMaxPositions as number) >= 0
      && finite(item.deepMinDropWinPct) && (item.deepMinDropWinPct as number) >= 0
  }
  const validStringArray = (item: unknown): boolean => item === undefined
    || (Array.isArray(item) && item.every((value) => typeof value === 'string'))
  const validCpArray = (item: unknown): boolean => item === undefined
    || (Array.isArray(item) && item.every(finite))
  const gamesValid = backup.games.every((game) => !!game && typeof game === 'object'
    && typeof game.id === 'string' && game.id.length > 0
    && typeof game.opponent === 'string'
    && (game.color === 'white' || game.color === 'black')
    && (game.result === 'win' || game.result === 'loss' || game.result === 'draw')
    && typeof game.date === 'string' && Number.isFinite(Date.parse(game.date))
    && typeof game.url === 'string'
    && typeof game.timeClass === 'string' && game.timeClass.length > 0
    && Array.isArray(game.errors) && game.errors.every(validError)
    && (game.moves === undefined || (Array.isArray(game.moves) && game.moves.every(validMove)))
    && (game.allMoves === undefined || (Array.isArray(game.allMoves) && game.allMoves.every(validAnalyzedPly)))
    && validStringArray(game.allSans)
    && validStringArray(game.allFens)
    && validCpArray(game.allCp)
    && (game.engineKind === undefined || game.engineKind === 'wasm' || game.engineKind === 'asm')
    && optionalString(game.engineName)
    && validAnalysisProfile(game.analysisProfile)
  )
  const botGames = backup.botGames ?? []
  const botGamesValid = Array.isArray(botGames) && botGames.every((game) => !!game
    && typeof game.id === 'string'
    && typeof game.createdAt === 'number'
    && (game.playerColor === 'white' || game.playerColor === 'black')
    && typeof game.difficulty === 'string'
    && (game.result === 'win' || game.result === 'loss' || game.result === 'draw')
    && typeof game.pgn === 'string'
    && Array.isArray(game.moves)
    && game.moves.every((move) => typeof move === 'string'))
  if (!gamesValid || !backup.trainingAttempts.every(isTrainingAttempt) || !botGamesValid) {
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
  const previousSettings = loadSettings()

  await setItemsAndWait({ [GAMES_KEY]: backup.games, [TRAINING_KEY]: backup.trainingAttempts, [BOT_GAMES_KEY]: botGames })
  saveSettings(settings)
  if (JSON.stringify(loadSettings()) !== JSON.stringify(settings)) {
    try {
      await setItemsAndWait({
        [GAMES_KEY]: previousGames,
        [TRAINING_KEY]: previousTrainingAttempts,
        [BOT_GAMES_KEY]: previousBotGames,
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
