export type FieldReviewLabel = 'positive' | 'negative' | 'uncertain'

export interface IndependentFieldVote {
  reviewerId: string
  label: FieldReviewLabel
  rationale: string
}

export interface FieldAdjudication {
  reviewerId: string
  label: 'positive' | 'negative'
  rationale: string
}

export interface FieldReviewConsensus {
  reviewStatus: 'pending' | 'reviewed' | 'adjudicated'
  label: FieldReviewLabel
  reviewerCount: number
  rationale: string
}

const MIN_RATIONALE_LENGTH = 20
const REVIEWER_ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_-]{1,39}$/

function validRationale(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length >= MIN_RATIONALE_LENGTH
}

function validVote(value: unknown): value is IndependentFieldVote {
  if (!value || typeof value !== 'object') return false
  const vote = value as Partial<IndependentFieldVote>
  return typeof vote.reviewerId === 'string'
    && REVIEWER_ID_PATTERN.test(vote.reviewerId)
    && (vote.label === 'positive' || vote.label === 'negative' || vote.label === 'uncertain')
    && validRationale(vote.rationale)
}

function validAdjudication(value: unknown): value is FieldAdjudication {
  if (!value || typeof value !== 'object') return false
  const decision = value as Partial<FieldAdjudication>
  return typeof decision.reviewerId === 'string'
    && REVIEWER_ID_PATTERN.test(decision.reviewerId)
    && (decision.label === 'positive' || decision.label === 'negative')
    && validRationale(decision.rationale)
}

/**
 * Resolves independently collected human votes. Reviewer IDs are supplied by
 * the review process; this function checks uniqueness but cannot authenticate
 * that two people are actually different.
 */
export function resolveFieldReviewConsensus(
  votes: IndependentFieldVote[],
  adjudication?: FieldAdjudication,
): FieldReviewConsensus {
  if (!Array.isArray(votes) || votes.some((vote) => !validVote(vote))) {
    throw new Error('Chaque vote doit avoir un réviseur, un label et une justification valide.')
  }

  const reviewerIds = new Set(votes.map((vote) => vote.reviewerId))
  if (reviewerIds.size !== votes.length) {
    throw new Error('Un même identifiant de réviseur ne peut pas compter deux fois.')
  }

  if (adjudication !== undefined) {
    if (!validAdjudication(adjudication)) {
      throw new Error('L’arbitrage doit avoir un réviseur, un label et une justification valide.')
    }
    if (reviewerIds.has(adjudication.reviewerId)) {
      throw new Error('L’arbitre doit être distinct des réviseurs initiaux.')
    }
  }

  const base = {
    reviewerCount: reviewerIds.size,
    label: 'uncertain' as const,
    rationale: votes.map((vote) => `${vote.reviewerId}: ${vote.rationale.trim()}`).join('\n'),
  }

  if (votes.length < 2) {
    return { ...base, reviewStatus: votes.length === 0 ? 'pending' : 'reviewed' }
  }

  const labels = new Set(votes.map((vote) => vote.label))
  if (labels.size === 1 && !labels.has('uncertain')) {
    return {
      reviewStatus: 'adjudicated',
      label: votes[0].label,
      reviewerCount: reviewerIds.size,
      rationale: base.rationale,
    }
  }

  if (!adjudication) {
    return { ...base, reviewStatus: 'reviewed' }
  }
  return {
    reviewStatus: 'adjudicated',
    label: adjudication.label,
    reviewerCount: reviewerIds.size + 1,
    rationale: `${base.rationale}\nArbitrage ${adjudication.reviewerId}: ${adjudication.rationale.trim()}`,
  }
}

/** Only adjudicated positive/negative records may contribute to field metrics. */
export function isEligibleForFieldMetrics(consensus: FieldReviewConsensus): boolean {
  return consensus.reviewStatus === 'adjudicated'
    && consensus.reviewerCount >= 2
    && (consensus.label === 'positive' || consensus.label === 'negative')
}
