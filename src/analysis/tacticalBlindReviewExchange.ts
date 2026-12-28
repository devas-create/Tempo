import type { TacticalFieldCandidate } from './tacticalFieldReview'
import type { FieldReviewLabel, IndependentFieldVote } from './endgameReviewConsensus'

export interface TacticalBlindReviewPosition {
  id: string
  fen: string
  theme: 'fork'
  side: 'white' | 'black'
  candidateMoveUci: string
  candidateMoveSan: string
}

export interface TacticalBlindReviewPacket {
  format: 'tempo-blind-tactical-review'
  version: 1
  packetId: string
  positions: TacticalBlindReviewPosition[]
}

export interface TacticalBlindReviewExport {
  packet: TacticalBlindReviewPacket
  /** Local-only reverse map; never include this in the reviewer-facing file. */
  candidateIdsByPositionId: Record<string, string>
}

export interface TacticalBlindReviewDecision {
  positionId: string
  label: FieldReviewLabel
  rationale: string
}

export interface TacticalBlindReviewResponse {
  format: 'tempo-blind-tactical-response'
  version: 1
  packetId: string
  reviewerId: string
  decisions: TacticalBlindReviewDecision[]
}

const REVIEWER_ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_-]{1,39}$/
const MIN_RATIONALE_LENGTH = 20
const PACKET_ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_-]{2,79}$/

export function createTacticalBlindReviewPacket(
  candidates: TacticalFieldCandidate[],
  packetId: string,
): TacticalBlindReviewExport {
  if (!PACKET_ID_PATTERN.test(packetId)) throw new Error('Identifiant de dossier invalide.')
  if (!Array.isArray(candidates) || candidates.length === 0) throw new Error('Le dossier doit contenir au moins une position.')
  const seen = new Set<string>()
  const candidateIdsByPositionId: Record<string, string> = {}
  const positions = candidates.map((candidate) => {
    if (!candidate || !candidate.id || seen.has(candidate.id)
      || typeof candidate.fen !== 'string' || !candidate.fen
      || (candidate.side !== 'white' && candidate.side !== 'black')
      || typeof candidate.candidateMoveUci !== 'string'
      || typeof candidate.candidateMoveSan !== 'string') {
      throw new Error('Une position du dossier est invalide ou dupliquée.')
    }
    seen.add(candidate.id)
    if (!globalThis.crypto?.randomUUID) throw new Error('Génération d’identifiants aléatoires indisponible dans ce navigateur sécurisé.')
    const positionId = globalThis.crypto.randomUUID()
    candidateIdsByPositionId[positionId] = candidate.id
    return {
      id: positionId,
      fen: candidate.fen,
      theme: 'fork' as const,
      side: candidate.side,
      candidateMoveUci: candidate.candidateMoveUci,
      candidateMoveSan: candidate.candidateMoveSan,
    }
  })
  return {
    packet: { format: 'tempo-blind-tactical-review', version: 1, packetId, positions },
    candidateIdsByPositionId,
  }
}

export function createTacticalBlindReviewResponseTemplate(packet: TacticalBlindReviewPacket) {
  return {
    format: 'tempo-blind-tactical-response' as const,
    version: 1 as const,
    packetId: packet.packetId,
    reviewerId: '',
    decisions: packet.positions.map((position) => ({
      positionId: position.id,
      label: 'uncertain' as const,
      rationale: '',
    })),
  }
}

export function importTacticalBlindReviewResponse(
  packet: TacticalBlindReviewPacket,
  value: unknown,
): { reviewerId: string; votesByPosition: Record<string, IndependentFieldVote> } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Fichier de réponse invalide.')
  const response = value as Partial<TacticalBlindReviewResponse>
  if (response.format !== 'tempo-blind-tactical-response' || response.version !== 1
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
    throw new Error('La réponse doit contenir exactement une décision pour chaque position.')
  }
  return { reviewerId: response.reviewerId, votesByPosition }
}
