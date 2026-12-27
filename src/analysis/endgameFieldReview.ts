import type { AnalyzedGame, AnalyzedPly } from '../data/games'
import type { IndependentFieldVote, FieldAdjudication, FieldReviewConsensus } from './endgameReviewConsensus'
import { classifyEndgame, detectDirectOpposition, type EndgameType } from './endgameAnalysis'
import { isTablebaseResult, type TablebaseResult } from './tablebase'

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
  /** Résultat tablebase optionnel, normalisé du point de vue Blancs, cache local. */
  tablebase?: TablebaseResult
  /** Coup joué dans la position (notation et UCI), lorsqu'il est disponible. */
  playedSan?: string
  playedUci?: string
  bestSan?: string
  bestUci?: string
  beforeCp?: number
  afterCp?: number
  lossCp?: number
  depth?: number
  /** Référence privée vers la partie locale ; exclue des exports. */
  sourceGameId: string
  opponent: string
  gameDate: string
  /** Votes indépendants importés depuis des dossiers aveugles. */
  independentVotes?: IndependentFieldVote[]
  /** Consensus calculé uniquement à partir des votes indépendants admissibles. */
  fieldConsensus?: FieldReviewConsensus
  /** Décision d'un arbitre distinct, conservée pour recalculer le consensus. */
  fieldAdjudication?: FieldAdjudication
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
    playedSan: move.san,
    playedUci: move.playedUci,
    bestSan: move.bestSan,
    bestUci: move.bestUci,
    beforeCp: move.beforeCp,
    afterCp: move.afterCp,
    lossCp: move.lossCp,
    depth: move.depth,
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

  // Collect broadly first: stopping at the cap would bias the sample toward
  // recent games and whichever prediction happens to occur most often.
  const buckets = new Map<string, EndgameFieldCandidate[]>()
  const orderedGames = [...games].sort((a, b) => b.date.localeCompare(a.date))

  for (const game of orderedGames) {
    if (!Array.isArray(game.allMoves) || game.allMoves.length === 0) continue
    const gameFingerprint = await fingerprint(`${game.id}\\u0000${game.url}`)
    const seenInGame = new Set<string>()

    for (const move of game.allMoves) {
      if (!move || typeof move.fen !== 'string' || !Number.isInteger(move.ply)) continue
      const classification = classifyEndgame(move.fen)
      if (!classification) continue

      for (const theme of ENDGAME_TYPES) {
        const dedupeKey = `${theme}:${move.fen}`
        if (seenInGame.has(dedupeKey)) continue
        const bucket = buckets.get(theme) ?? []
        bucket.push(candidate(game, move, gameFingerprint, theme, classification.type === theme))
        buckets.set(theme, bucket)
        seenInGame.add(dedupeKey)
      }

      if (classification.type === 'pawn-endgame') {
        const theme = 'opposition'
        const dedupeKey = `${theme}:${move.fen}`
        if (!seenInGame.has(dedupeKey)) {
          const bucket = buckets.get(theme) ?? []
          bucket.push(candidate(game, move, gameFingerprint, theme, detectDirectOpposition(move.fen) !== null))
          buckets.set(theme, bucket)
          seenInGame.add(dedupeKey)
        }
      }
    }
  }

  // Deterministic, approximately balanced sampling with at most three
  // positions per source game and theme.
  const selected: EndgameFieldCandidate[] = []
  for (const candidates of buckets.values()) {
    const ordered = [...candidates].sort((a, b) => a.id.localeCompare(b.id))
    const positives = ordered.filter((item) => item.detectorPrediction === true)
    const negatives = ordered.filter((item) => item.detectorPrediction === false)
    const targetPerClass = Math.ceil(maxPerTheme / 2)
    const chosen: EndgameFieldCandidate[] = []
    const countsByGame = new Map<string, number>()
    const chosenIds = new Set<string>()

    const take = (pool: EndgameFieldCandidate[], limit: number) => {
      let taken = 0
      for (const item of pool) {
        if (chosen.length >= maxPerTheme || taken >= limit) break
        const count = countsByGame.get(item.gameFingerprint) ?? 0
        if (count >= 3 || chosenIds.has(item.id)) continue
        chosen.push(item)
        chosenIds.add(item.id)
        countsByGame.set(item.gameFingerprint, count + 1)
        taken += 1
      }
    }

    take(positives, targetPerClass)
    take(negatives, targetPerClass)
    if (chosen.length < maxPerTheme) {
      take(positives.filter((item) => !chosenIds.has(item.id)), maxPerTheme)
      take(negatives.filter((item) => !chosenIds.has(item.id)), maxPerTheme)
    }
    selected.push(...chosen)
  }

  return selected
}

export function mergeFieldReviewCandidates(
  generated: EndgameFieldCandidate[],
  saved: EndgameFieldCandidate[],
): EndgameFieldCandidate[] {
  const savedById = new Map(saved.map((item) => [item.id, item]))
  const generatedIds = new Set(generated.map((item) => item.id))
  const refreshed = generated.map((item) => savedById.get(item.id) ?? item)
  // Preserve reviewed positions even when a later bounded extraction omits them.
  const retained = saved.filter((item) => !generatedIds.has(item.id))
  return [...refreshed, ...retained]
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
      tablebase: item.tablebase,
      playedSan: item.playedSan,
      playedUci: item.playedUci,
      bestSan: item.bestSan,
      bestUci: item.bestUci,
      beforeCp: item.beforeCp,
      afterCp: item.afterCp,
      lossCp: item.lossCp,
      depth: item.depth,
      independentVotes: item.independentVotes,
      fieldConsensus: item.fieldConsensus,
      fieldAdjudication: item.fieldAdjudication,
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
    && (item.playedSan === undefined || typeof item.playedSan === 'string')
    && (item.playedUci === undefined || typeof item.playedUci === 'string')
    && (item.bestSan === undefined || typeof item.bestSan === 'string')
    && (item.bestUci === undefined || typeof item.bestUci === 'string')
    && (item.beforeCp === undefined || typeof item.beforeCp === 'number')
    && (item.afterCp === undefined || typeof item.afterCp === 'number')
    && (item.lossCp === undefined || typeof item.lossCp === 'number')
    && (item.depth === undefined || typeof item.depth === 'number')
    && typeof item.sourceGameId === 'string'
    && typeof item.opponent === 'string'
    && typeof item.gameDate === 'string'
    && (item.independentVotes === undefined || (Array.isArray(item.independentVotes) && item.independentVotes.every((vote) => vote && typeof vote.reviewerId === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{1,39}$/.test(vote.reviewerId) && (vote.label === 'positive' || vote.label === 'negative' || vote.label === 'uncertain') && typeof vote.rationale === 'string' && vote.rationale.trim().length >= MIN_RATIONALE_LENGTH) && new Set(item.independentVotes.map((vote) => vote.reviewerId)).size === item.independentVotes.length))
    && (item.fieldConsensus === undefined || (item.fieldConsensus && ['pending', 'reviewed', 'adjudicated'].includes(item.fieldConsensus.reviewStatus) && ['positive', 'negative', 'uncertain'].includes(item.fieldConsensus.label) && Number.isInteger(item.fieldConsensus.reviewerCount) && item.fieldConsensus.reviewerCount >= 0 && typeof item.fieldConsensus.rationale === 'string'))
    && (item.fieldAdjudication === undefined || (item.fieldAdjudication && typeof item.fieldAdjudication.reviewerId === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{1,39}$/.test(item.fieldAdjudication.reviewerId) && (item.fieldAdjudication.label === 'positive' || item.fieldAdjudication.label === 'negative') && typeof item.fieldAdjudication.rationale === 'string' && item.fieldAdjudication.rationale.trim().length >= MIN_RATIONALE_LENGTH && Array.isArray(item.independentVotes) && !item.independentVotes.some((vote) => vote.reviewerId === item.fieldAdjudication?.reviewerId)))
    && (item.tablebase === undefined || isTablebaseResult(item.tablebase))
}
