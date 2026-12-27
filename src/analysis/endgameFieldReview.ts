import type { AnalyzedGame, AnalyzedPly } from '../data/games'
import { classifyEndgame, detectDirectOpposition, type EndgameType } from './endgameAnalysis'

export type FieldReviewLabel = 'positive' | 'negative' | 'uncertain'
export type FieldReviewStatus = 'pending' | 'reviewed'

export interface EndgameFieldCandidate {
  id: string
  source: 'chesscom'
  gameFingerprint: string
  ply: number
  fen: string
  theme: EndgameType | 'opposition'
  side: 'white' | 'black'
  label: FieldReviewLabel
  rationale: string
  reviewStatus: FieldReviewStatus
  reviewerCount: number
  /** Sortie du détecteur avant annotation humaine ; null si aucun détecteur n'existe. */
  detectorPrediction: boolean | null
  /** Référence privée vers la partie locale ; exclue des exports. */
  sourceGameId: string
  opponent: string
  gameDate: string
}

const ENDGAME_TYPES: EndgameType[] = [
  'pawn-endgame', 'rook-endgame', 'bishop-endgame',
  'knight-endgame', 'queen-endgame', 'minor-endgame',
]
const MIN_RATIONALE_LENGTH = 20

async function fingerprint(value: string): Promise<string> {
  if (!globalThis.crypto?.subtle) throw new Error('SHA-256 indisponible dans ce navigateur sécurisé.')
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

function candidate(
  game: AnalyzedGame,
  move: AnalyzedPly,
  gameFingerprint: string,
  theme: EndgameType | 'opposition',
  detectorPrediction: boolean,
): EndgameFieldCandidate {
  return {
    id: `eg-${gameFingerprint.slice(0, 12)}-${move.ply}-${theme}`,
    source: 'chesscom',
    gameFingerprint,
    ply: move.ply,
    fen: move.fen,
    theme,
    side: move.color,
    label: 'uncertain',
    rationale: 'Annotation humaine à effectuer avant toute utilisation statistique.',
    reviewStatus: 'pending',
    reviewerCount: 0,
    detectorPrediction,
    sourceGameId: game.id,
    opponent: game.opponent,
    gameDate: game.date,
  }
}

/**
 * Builds a bounded, local-only review queue from already analysed Chess.com games.
 * Classification candidates include positive and negative detector predictions;
 * opposition candidates are sampled only from pawn endings.
 */
export async function buildEndgameFieldCandidates(
  games: AnalyzedGame[],
  maxPerTheme = 40,
): Promise<EndgameFieldCandidate[]> {
  if (!Number.isInteger(maxPerTheme) || maxPerTheme < 1 || maxPerTheme > 500) {
    throw new Error('La taille de l’échantillon doit être comprise entre 1 et 500 par thème.')
  }

  const buckets = new Map<string, EndgameFieldCandidate[]>()
  const perGame = new Map<string, number>()
  const orderedGames = [...games].sort((a, b) => b.date.localeCompare(a.date))

  for (const game of orderedGames) {
    if (!Array.isArray(game.allMoves) || game.allMoves.length === 0) continue
    const gameFingerprint = await fingerprint(`${game.id}\u0000${game.url}`)
    const seenInGame = new Set<string>()

    for (const move of game.allMoves) {
      if (!move || typeof move.fen !== 'string' || !Number.isInteger(move.ply)) continue
      const classification = classifyEndgame(move.fen)
      if (!classification) continue
      const positionKey = move.fen

      for (const theme of ENDGAME_TYPES) {
        const bucket = buckets.get(theme) ?? []
        const gameThemeKey = `${game.id}:${theme}`
        const countForGame = perGame.get(gameThemeKey) ?? 0
        const dedupeKey = `${theme}:${positionKey}`
        if (bucket.length >= maxPerTheme || countForGame >= 3 || seenInGame.has(dedupeKey)) continue
        bucket.push(candidate(game, move, gameFingerprint, theme, classification.type === theme))
        buckets.set(theme, bucket)
        perGame.set(gameThemeKey, countForGame + 1)
        seenInGame.add(dedupeKey)
      }

      if (classification.type === 'pawn-endgame') {
        const theme = 'opposition'
        const bucket = buckets.get(theme) ?? []
        const gameThemeKey = `${game.id}:${theme}`
        const countForGame = perGame.get(gameThemeKey) ?? 0
        const dedupeKey = `${theme}:${positionKey}`
        if (bucket.length < maxPerTheme && countForGame < 3 && !seenInGame.has(dedupeKey)) {
          bucket.push(candidate(game, move, gameFingerprint, theme, detectDirectOpposition(move.fen) !== null))
          buckets.set(theme, bucket)
          perGame.set(gameThemeKey, countForGame + 1)
          seenInGame.add(dedupeKey)
        }
      }
    }
  }

  return [...buckets.values()].flat()
}

export function mergeFieldReviewCandidates(
  generated: EndgameFieldCandidate[],
  saved: EndgameFieldCandidate[],
): EndgameFieldCandidate[] {
  const savedById = new Map(saved.map((item) => [item.id, item]))
  return generated.map((item) => savedById.get(item.id) ?? item)
}

export function toExportableFieldRecords(candidates: EndgameFieldCandidate[]) {
  return candidates
    .filter((item) => item.reviewStatus === 'reviewed')
    .map((item) => ({
      id: item.id,
      source: item.source,
      gameFingerprint: item.gameFingerprint,
      ply: item.ply,
      fen: item.fen,
      theme: item.theme,
      side: item.side,
      label: item.label,
      rationale: item.rationale,
      reviewStatus: 'reviewed' as const,
      reviewerCount: item.reviewerCount,
      detectorPrediction: item.detectorPrediction,
    }))
}

export function isValidFieldRationale(value: string): boolean {
  return value.trim().length >= MIN_RATIONALE_LENGTH
}

/** Strict guard used when restoring a local backup. */
export function isEndgameFieldCandidate(value: unknown): value is EndgameFieldCandidate {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const item = value as Partial<EndgameFieldCandidate>
  const themes: Array<EndgameFieldCandidate['theme']> = [...ENDGAME_TYPES, 'opposition']
  return typeof item.id === 'string'
    && item.source === 'chesscom'
    && typeof item.gameFingerprint === 'string' && /^[a-f0-9]{64}$/.test(item.gameFingerprint)
    && Number.isInteger(item.ply) && (item.ply ?? 0) > 0
    && typeof item.fen === 'string' && classifyEndgame(item.fen) !== null
    && themes.includes(item.theme as EndgameFieldCandidate['theme'])
    && (item.side === 'white' || item.side === 'black')
    && (item.label === 'positive' || item.label === 'negative' || item.label === 'uncertain')
    && typeof item.rationale === 'string' && item.rationale.trim().length >= MIN_RATIONALE_LENGTH
    && (item.reviewStatus === 'pending' || item.reviewStatus === 'reviewed')
    && Number.isInteger(item.reviewerCount) && (item.reviewerCount ?? -1) >= 0
    && (item.reviewStatus !== 'reviewed' || item.reviewerCount === 1)
    && (item.detectorPrediction === null || typeof item.detectorPrediction === 'boolean')
    && typeof item.sourceGameId === 'string'
    && typeof item.opponent === 'string'
    && typeof item.gameDate === 'string'
}
