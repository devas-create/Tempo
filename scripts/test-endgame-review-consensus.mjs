import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})

try {
  const { resolveFieldReviewConsensus, isEligibleForFieldMetrics } =
    await server.ssrLoadModule('/src/analysis/endgameReviewConsensus.ts')

  const voteA = { reviewerId: 'reviewer-a', label: 'positive', rationale: 'The exact position contains the stated king opposition motif.' }
  const voteB = { reviewerId: 'reviewer-b', label: 'positive', rationale: 'The kings are aligned with one square between them and the side to move lacks the opposition.' }
  const negativeVote = { reviewerId: 'reviewer-b', label: 'negative', rationale: 'The kings are not in direct opposition on a rank or file in this position.' }
  const arbiter = { reviewerId: 'arbiter-c', label: 'negative', rationale: 'The motif is absent because the kings are separated diagonally, not on one axis.' }

  const empty = resolveFieldReviewConsensus([])
  assert.equal(empty.reviewStatus, 'pending')
  assert.equal(isEligibleForFieldMetrics(empty), false)

  const single = resolveFieldReviewConsensus([voteA])
  assert.equal(single.reviewStatus, 'reviewed')
  assert.equal(single.reviewerCount, 1)
  assert.equal(isEligibleForFieldMetrics(single), false)

  const agreed = resolveFieldReviewConsensus([voteA, voteB])
  assert.equal(agreed.reviewStatus, 'adjudicated')
  assert.equal(agreed.label, 'positive')
  assert.equal(agreed.reviewerCount, 2)
  assert.equal(isEligibleForFieldMetrics(agreed), true)

  const conflict = resolveFieldReviewConsensus([voteA, negativeVote])
  assert.equal(conflict.reviewStatus, 'reviewed')
  assert.equal(conflict.label, 'uncertain')
  assert.equal(isEligibleForFieldMetrics(conflict), false)

  const adjudicated = resolveFieldReviewConsensus([voteA, negativeVote], arbiter)
  assert.equal(adjudicated.reviewStatus, 'adjudicated')
  assert.equal(adjudicated.label, 'negative')
  assert.equal(adjudicated.reviewerCount, 3)
  assert.equal(isEligibleForFieldMetrics(adjudicated), true)

  const uncertain = resolveFieldReviewConsensus([
    voteA,
    { reviewerId: 'reviewer-b', label: 'uncertain', rationale: 'The position is ambiguous without checking the full game context.' },
  ])
  assert.equal(uncertain.reviewStatus, 'reviewed')
  assert.equal(isEligibleForFieldMetrics(uncertain), false)

  assert.throws(() => resolveFieldReviewConsensus([voteA, { ...voteB, reviewerId: 'reviewer-a' }]), /identifiant/)
  assert.throws(() => resolveFieldReviewConsensus([voteA, negativeVote], { ...arbiter, reviewerId: 'reviewer-a' }), /distinct/)
  assert.throws(() => resolveFieldReviewConsensus([{ ...voteA, rationale: 'too short' }]), /justification/)
  assert.throws(() => resolveFieldReviewConsensus([voteA, voteB], { ...arbiter, label: 'uncertain' }), /justification/)

  console.log(JSON.stringify({
    label: 'independent endgame review consensus contract; no real-world accuracy estimate',
    scenarios: 10,
    validation: 'passed',
  }, null, 2))
} finally {
  await server.close()
}
