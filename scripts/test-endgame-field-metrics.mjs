import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})

try {
  const { calculateEndgameFieldMetrics } = await server.ssrLoadModule('/src/analysis/endgameFieldMetrics.ts')
  const base = {
    source: 'chesscom', gameFingerprint: 'a'.repeat(64), ply: 40,
    fen: '4k3/8/8/4P3/4K3/8/8/8 b - - 0 1', theme: 'pawn-endgame',
    side: 'black', label: 'uncertain', rationale: 'Awaiting independent review of this position.',
    reviewStatus: 'pending', reviewerCount: 0, detectorPrediction: false,
    sourceGameId: 'private-game', opponent: 'private-opponent', gameDate: '2026-12-01',
  }
  const consensus = (label) => ({ reviewStatus: 'adjudicated', label, reviewerCount: 2, rationale: 'Two independent reviewers agree on the position.' })
  const records = [
    { ...base, id: 'tp', detectorPrediction: true, fieldConsensus: consensus('positive') },
    { ...base, id: 'fp', detectorPrediction: true, fieldConsensus: consensus('negative') },
    { ...base, id: 'fn', detectorPrediction: false, fieldConsensus: consensus('positive') },
    { ...base, id: 'tn', detectorPrediction: false, fieldConsensus: consensus('negative') },
    { ...base, id: 'single', detectorPrediction: true, fieldConsensus: { ...consensus('positive'), reviewStatus: 'reviewed', reviewerCount: 1 } },
    { ...base, id: 'uncertain', fieldConsensus: consensus('uncertain') },
    { ...base, id: 'no-detector', detectorPrediction: null, fieldConsensus: consensus('positive') },
    { ...base, id: 'pending' },
  ]
  const [metrics] = calculateEndgameFieldMetrics(records)
  assert.deepEqual(
    [metrics.truePositive, metrics.falsePositive, metrics.falseNegative, metrics.trueNegative],
    [1, 1, 1, 1],
  )
  assert.equal(metrics.eligible, 4)
  assert.equal(metrics.excludedNoPrediction, 1)
  assert.equal(metrics.pendingOrUnadjudicated, 3)
  assert.equal(metrics.precision, 0.5)
  assert.equal(metrics.recall, 0.5)
  assert.equal(metrics.specificity, 0.5)
  assert.equal(metrics.f1, 0.5)

  const empty = calculateEndgameFieldMetrics([{ ...base, id: 'only-negative', detectorPrediction: false, fieldConsensus: consensus('negative') }])[0]
  assert.equal(empty.precision, null)
  assert.equal(empty.recall, null)
  assert.equal(empty.specificity, 1)
  assert.equal(empty.f1, null)

  console.log(JSON.stringify({
    label: 'endgame field metrics; synthetic confusion-matrix fixtures only',
    scenarios: records.length + 1,
    validation: 'passed',
  }, null, 2))
} finally {
  await server.close()
}
