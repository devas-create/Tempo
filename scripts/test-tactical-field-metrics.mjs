import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})

try {
  const { calculateTacticalFieldMetrics } = await server.ssrLoadModule('/src/analysis/tacticalFieldMetrics.ts')
  const fingerprintA = 'a'.repeat(64)
  const fingerprintB = 'b'.repeat(64)
  const consensus = (label, reviewerCount = 2, reviewStatus = 'adjudicated') => ({
    reviewStatus,
    label,
    reviewerCount,
    rationale: 'Independent reviewers assessed the exact position and tactical line.',
  })
  const references = [
    { id: 'tp', gameFingerprint: fingerprintA, theme: 'fork', detectorPrediction: true, fieldConsensus: consensus('positive') },
    { id: 'fp', gameFingerprint: fingerprintA, theme: 'fork', detectorPrediction: true, fieldConsensus: consensus('negative') },
    { id: 'fn', gameFingerprint: fingerprintB, theme: 'fork', detectorPrediction: false, fieldConsensus: consensus('positive') },
    { id: 'tn', gameFingerprint: fingerprintB, theme: 'fork', detectorPrediction: false, fieldConsensus: consensus('negative') },
    { id: 'pending', gameFingerprint: fingerprintB, theme: 'fork', detectorPrediction: true },
    { id: 'one-review', gameFingerprint: fingerprintB, theme: 'fork', detectorPrediction: true, fieldConsensus: consensus('positive', 1, 'reviewed') },
    { id: 'no-prediction', gameFingerprint: fingerprintB, theme: 'fork', detectorPrediction: null, fieldConsensus: consensus('positive') },
    { id: 'other-theme', gameFingerprint: fingerprintA, theme: 'pin', detectorPrediction: false, fieldConsensus: consensus('positive') },
  ]

  const metrics = calculateTacticalFieldMetrics(references)
  const fork = metrics.find((item) => item.theme === 'fork')
  assert.equal(fork.truePositive, 1)
  assert.equal(fork.falsePositive, 1)
  assert.equal(fork.falseNegative, 1)
  assert.equal(fork.trueNegative, 1)
  assert.equal(fork.eligible, 4)
  assert.equal(fork.games, 2)
  assert.equal(fork.pendingOrUnadjudicated, 2)
  assert.equal(fork.excludedNoPrediction, 1)
  assert.equal(fork.precision, 0.5)
  assert.equal(fork.recall, 0.5)
  assert.equal(fork.specificity, 0.5)
  assert.equal(fork.f1, 0.5)

  const pin = metrics.find((item) => item.theme === 'pin')
  assert.equal(pin.truePositive, 0)
  assert.equal(pin.falseNegative, 1)
  assert.equal(pin.precision, null)
  assert.equal(pin.recall, 0)
  assert.equal(pin.specificity, null)
  assert.equal(pin.f1, null)

  assert.throws(() => calculateTacticalFieldMetrics([
    references[0],
    { ...references[1], id: references[0].id },
  ]), /dupliquée/)
  assert.throws(() => calculateTacticalFieldMetrics([
    { ...references[0], gameFingerprint: 'raw-game-id' },
  ]), /champs invalides/)
  assert.throws(() => calculateTacticalFieldMetrics(null), /liste/)

  console.log('tactical field metrics: all assertions passed')
} finally {
  await server.close()
}
