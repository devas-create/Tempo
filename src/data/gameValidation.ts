import type { AnalyzedGame } from './games'

/**
 * Validation profonde d'une partie analysée, partagée entre le chargement
 * du stockage (quarantaine des entrées invalides) et la restauration de
 * sauvegarde. Une entrée qui échoue ici ne doit ni planter l'app ni
 * empoisonner les statistiques.
 */

const finite = (item: unknown): item is number => typeof item === 'number' && Number.isFinite(item)
const optionalFinite = (item: unknown): boolean => item === undefined || item === null || finite(item)
const optionalString = (item: unknown): boolean => item === undefined || typeof item === 'string'

function validMove(move: unknown): boolean {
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

function validAnalyzedPly(move: unknown): boolean {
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

function validError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const item = error as Record<string, unknown>
  return Number.isSafeInteger(item.ply) && (item.ply as number) >= 0
    && typeof item.san === 'string' && finite(item.lossCp)
    && ['blunder', 'mistake', 'inaccuracy'].includes(String(item.category))
    && optionalString(item.fen) && optionalString(item.bestUci)
    && optionalString(item.bestSan) && optionalString(item.playedUci)
}

function validAnalysisProfile(profile: unknown): boolean {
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

export function isAnalyzedGame(game: unknown): game is AnalyzedGame {
  if (!game || typeof game !== 'object') return false
  const item = game as Record<string, unknown>
  return typeof item.id === 'string' && item.id.length > 0
    && typeof item.opponent === 'string'
    && (item.color === 'white' || item.color === 'black')
    && (item.result === 'win' || item.result === 'loss' || item.result === 'draw')
    && typeof item.date === 'string' && Number.isFinite(Date.parse(item.date))
    && typeof item.url === 'string'
    && typeof item.timeClass === 'string' && item.timeClass.length > 0
    && Array.isArray(item.errors) && item.errors.every(validError)
    && (item.moves === undefined || (Array.isArray(item.moves) && item.moves.every(validMove)))
    && (item.allMoves === undefined || (Array.isArray(item.allMoves) && item.allMoves.every(validAnalyzedPly)))
    && validStringArray(item.allSans)
    && validStringArray(item.allFens)
    && validCpArray(item.allCp)
    && (item.engineKind === undefined || item.engineKind === 'wasm' || item.engineKind === 'asm')
    && optionalString(item.engineName)
    && validAnalysisProfile(item.analysisProfile)
}
