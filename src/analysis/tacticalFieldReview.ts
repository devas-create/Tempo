import { Chess } from 'chess.js'
import type { AnalyzedGame } from '../data/games'
import { themesCreatedBy } from './skillDiagnostics'
import {
  resolveFieldReviewConsensus,
  type FieldAdjudication,
  type FieldReviewConsensus,
  type IndependentFieldVote,
} from './endgameReviewConsensus'

export interface TacticalFieldCandidate {
  id: string
  gameFingerprint: string
  ply: number
  fen: string
  theme: 'fork'
  side: 'white' | 'black'
  candidateMoveUci: string
  candidateMoveSan: string
  detectorPrediction: boolean
  independentVotes?: IndependentFieldVote[]
  fieldConsensus?: FieldReviewConsensus
  fieldAdjudication?: FieldAdjudication
}

const UCI_PATTERN = /^[a-h][1-8][a-h][1-8][qrbn]?$/

async function sha256(value: string): Promise<string> {
  if (!globalThis.crypto?.subtle) throw new Error('SHA-256 indisponible dans ce navigateur sécurisé.')
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

function moveSan(fen: string, uci: string): string | null {
  try {
    const position = new Chess(fen)
    const move = position.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci[4],
    })
    return move?.san ?? null
  } catch {
    return null
  }
}

/**
 * Extracts a deterministic, prediction-stratified review sample from locally
 * analysed decisions by the player. The balanced sample is for error discovery,
 * not for estimating population prevalence or deployment precision.
 */
export async function buildTacticalFieldCandidates(
  games: AnalyzedGame[],
  maxPerPrediction = 60,
): Promise<TacticalFieldCandidate[]> {
  if (!Number.isInteger(maxPerPrediction) || maxPerPrediction < 1 || maxPerPrediction > 500) {
    throw new Error('La taille doit être comprise entre 1 et 500 positions par groupe de prédiction.')
  }

  const pools: Record<'positive' | 'negative', TacticalFieldCandidate[]> = { positive: [], negative: [] }
  const orderedGames = [...games].sort((a, b) => a.id.localeCompare(b.id))
  const seenPositions = new Set<string>()

  for (const game of orderedGames) {
    if (!Array.isArray(game.allMoves) || game.allMoves.length === 0) continue
    const gameFingerprint = await sha256(`${game.id}\u0000${game.url}`)
    const seenInGame = new Set<string>()

    for (const move of game.allMoves) {
      if (!move || move.color !== game.color || !Number.isInteger(move.ply)
        || typeof move.fen !== 'string' || typeof move.bestUci !== 'string'
        || !UCI_PATTERN.test(move.bestUci)) continue
      const positionKey = `${move.fen}\u0000${move.bestUci}`
      if (seenInGame.has(positionKey) || seenPositions.has(positionKey)) continue
      const san = moveSan(move.fen, move.bestUci)
      if (!san) continue
      seenInGame.add(positionKey)
      seenPositions.add(positionKey)

      const detectorPrediction = themesCreatedBy(move.fen, move.bestUci).has('fork')
      const id = `tf-${(await sha256(`${gameFingerprint}\u0000${move.ply}\u0000${positionKey}`)).slice(0, 24)}`
      pools[detectorPrediction ? 'positive' : 'negative'].push({
        id,
        gameFingerprint,
        ply: move.ply,
        fen: move.fen,
        theme: 'fork',
        side: move.color,
        candidateMoveUci: move.bestUci,
        candidateMoveSan: san,
        detectorPrediction,
      })
    }
  }

  const selected: TacticalFieldCandidate[] = []
  for (const prediction of ['positive', 'negative'] as const) {
    const ordered = pools[prediction].sort((a, b) => a.id.localeCompare(b.id))
    const countsByGame = new Map<string, number>()
    let selectedCount = 0
    for (const candidate of ordered) {
      if (selectedCount >= maxPerPrediction) break
      const count = countsByGame.get(candidate.gameFingerprint) ?? 0
      if (count >= 3) continue
      selected.push(candidate)
      selectedCount += 1
      countsByGame.set(candidate.gameFingerprint, count + 1)
    }
  }
  return selected.sort((a, b) => a.id.localeCompare(b.id))
}

export function mergeTacticalFieldCandidates(
  generated: TacticalFieldCandidate[],
  saved: TacticalFieldCandidate[],
): TacticalFieldCandidate[] {
  const savedById = new Map(saved.map((item) => [item.id, item]))
  const generatedIds = new Set(generated.map((item) => item.id))
  return [
    ...generated.map((item) => savedById.get(item.id) ?? item),
    ...saved.filter((item) => !generatedIds.has(item.id)),
  ]
}

export function isTacticalFieldCandidate(value: unknown): value is TacticalFieldCandidate {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const item = value as Partial<TacticalFieldCandidate>
  if (!(typeof item.id === 'string' && /^tf-[a-f0-9]{24}$/.test(item.id)
    && typeof item.gameFingerprint === 'string' && /^[a-f0-9]{64}$/.test(item.gameFingerprint)
    && Number.isInteger(item.ply) && (item.ply ?? 0) >= 0
    && typeof item.fen === 'string'
    && item.theme === 'fork'
    && (item.side === 'white' || item.side === 'black')
    && typeof item.candidateMoveUci === 'string' && UCI_PATTERN.test(item.candidateMoveUci)
    && typeof item.candidateMoveSan === 'string' && item.candidateMoveSan.length > 0
    && typeof item.detectorPrediction === 'boolean'
    && (item.independentVotes === undefined || (
      Array.isArray(item.independentVotes)
      && item.independentVotes.every((vote) => vote
        && typeof vote.reviewerId === 'string'
        && /^[a-zA-Z0-9][a-zA-Z0-9_-]{1,39}$/.test(vote.reviewerId)
        && ['positive', 'negative', 'uncertain'].includes(vote.label)
        && typeof vote.rationale === 'string'
        && vote.rationale.trim().length >= 20)
      && new Set(item.independentVotes.map((vote) => vote.reviewerId)).size === item.independentVotes.length
    ))
    && (item.fieldAdjudication === undefined || (
      typeof item.fieldAdjudication.reviewerId === 'string'
      && /^[a-zA-Z0-9][a-zA-Z0-9_-]{1,39}$/.test(item.fieldAdjudication.reviewerId)
      && (item.fieldAdjudication.label === 'positive' || item.fieldAdjudication.label === 'negative')
      && typeof item.fieldAdjudication.rationale === 'string'
      && item.fieldAdjudication.rationale.trim().length >= 20
    ))
    && (item.fieldConsensus === undefined || (
      typeof item.fieldConsensus === 'object'
      && item.fieldConsensus !== null
      && ['pending', 'reviewed', 'adjudicated'].includes(item.fieldConsensus.reviewStatus)
      && ['positive', 'negative', 'uncertain'].includes(item.fieldConsensus.label)
      && Number.isInteger(item.fieldConsensus.reviewerCount)
      && typeof item.fieldConsensus.rationale === 'string'
    )))) return false

  try {
    const position = new Chess(item.fen!)
    const sideToMove = position.turn() === 'w' ? 'white' : 'black'
    if (sideToMove !== item.side) return false
    const move = position.move({
      from: item.candidateMoveUci!.slice(0, 2),
      to: item.candidateMoveUci!.slice(2, 4),
      promotion: item.candidateMoveUci![4],
    })
    if (!move || move.san !== item.candidateMoveSan) return false

    const votes = item.independentVotes ?? []
    if (item.fieldAdjudication && votes.some((vote) => vote.reviewerId === item.fieldAdjudication?.reviewerId)) return false
    const shouldHaveConsensus = votes.length > 0 || item.fieldAdjudication !== undefined
    if (!shouldHaveConsensus) return item.fieldConsensus === undefined
    if (!item.fieldConsensus) return false
    const expected = resolveFieldReviewConsensus(votes, item.fieldAdjudication)
    return expected.reviewStatus === item.fieldConsensus.reviewStatus
      && expected.label === item.fieldConsensus.label
      && expected.reviewerCount === item.fieldConsensus.reviewerCount
      && expected.rationale === item.fieldConsensus.rationale
  } catch {
    return false
  }
}

export function toTacticalFieldReferences(candidates: TacticalFieldCandidate[]) {
  return candidates.map(({ id, gameFingerprint, theme, detectorPrediction, fieldConsensus }) => ({
    id,
    gameFingerprint,
    theme,
    detectorPrediction,
    ...(fieldConsensus ? { fieldConsensus } : {}),
  }))
}

export type { FieldAdjudication, FieldReviewConsensus, IndependentFieldVote }
