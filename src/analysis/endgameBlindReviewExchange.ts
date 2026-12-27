import type { EndgameFieldCandidate } from './endgameFieldReview'
import type { FieldReviewLabel, IndependentFieldVote } from './endgameReviewConsensus'

export interface BlindReviewPosition {
  id: string
  fen: string
  theme: EndgameFieldCandidate['theme']
  side: 'white' | 'black'
  ply: number
  playedSan?: string
}

export interface BlindReviewPacket {
  format: 'tempo-blind-endgame-review'
  version: 1
  packetId: string
  positions: BlindReviewPosition[]
}

export interface BlindReviewDecision {
  positionId: string
  label: FieldReviewLabel
  rationale: string
}

export interface BlindReviewResponse {
  format: 'tempo-blind-endgame-response'
  version: 1
  packetId: string
  reviewerId: string
  decisions: BlindReviewDecision[]
}

const REVIEWER_ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_-]{1,39}$/
const MIN_RATIONALE_LENGTH = 20

function validPacketId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{2,79}$/.test(value)
}

/** Builds a reviewer-facing packet without Tempo predictions, previous labels, rationales or game identity. */
export function createBlindReviewPacket(
  candidates: EndgameFieldCandidate[],
  packetId: string,
): BlindReviewPacket {
  if (!validPacketId(packetId)) throw new Error('Identifiant de dossier invalide.')
  if (!Array.isArray(candidates) || candidates.length === 0) throw new Error('Le dossier doit contenir au moins une position.')
  const seen = new Set<string>()
  const positions = candidates.map((item) => {
    if (!item || typeof item.id !== 'string' || !item.id || seen.has(item.id)
      || typeof item.fen !== 'string' || !item.fen
      || !Number.isInteger(item.ply) || item.ply < 1
      || (item.side !== 'white' && item.side !== 'black')) {
      throw new Error('Une position du dossier est invalide ou dupliquée.')
    }
    seen.add(item.id)
    return {
      id: item.id,
      fen: item.fen,
      theme: item.theme,
      side: item.side,
      ply: item.ply,
      ...(item.playedSan ? { playedSan: item.playedSan } : {}),
    }
  })
  return { format: 'tempo-blind-endgame-review', version: 1, packetId, positions }
}

/** Validates a response against its original packet and returns normalized independent votes. */
export function importBlindReviewResponse(
  packet: BlindReviewPacket,
  value: unknown,
): { reviewerId: string; votesByPosition: Record<string, IndependentFieldVote> } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Fichier de réponse invalide.')
  }
  const response = value as Partial<BlindReviewResponse>
  if (response.format !== 'tempo-blind-endgame-response' || response.version !== 1
    || response.packetId !== packet.packetId
    || typeof response.reviewerId !== 'string' || !REVIEWER_ID_PATTERN.test(response.reviewerId)
    || !Array.isArray(response.decisions)) {
    throw new Error('La réponse ne correspond pas au dossier ou son réviseur est invalide.')
  }

  const allowedIds = new Set(packet.positions.map((position) => position.id))
  const votesByPosition: Record<string, IndependentFieldVote> = {}
  for (const decision of response.decisions) {
    if (!decision || typeof decision.positionId !== 'string' || !allowedIds.has(decision.positionId)
      || Object.prototype.hasOwnProperty.call(votesByPosition, decision.positionId)
      || !(['positive', 'negative', 'uncertain'] as FieldReviewLabel[]).includes(decision.label)
      || typeof decision.rationale !== 'string' || decision.rationale.trim().length < MIN_RATIONALE_LENGTH) {
      throw new Error('Une décision est invalide, dupliquée ou ne fait pas partie du dossier.')
    }
    votesByPosition[decision.positionId] = {
      reviewerId: response.reviewerId,
      label: decision.label,
      rationale: decision.rationale.trim(),
    }
  }
  if (Object.keys(votesByPosition).length !== packet.positions.length) {
    throw new Error('La réponse doit contenir exactement une décision pour chaque position du dossier.')
  }
  return { reviewerId: response.reviewerId, votesByPosition }
}
