import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})

try {
  const { calculateRookEndgameFamilyMetrics } = await server.ssrLoadModule('/src/analysis/rookEndgameFamilyMetrics.ts')
  const records = [
    { id: 'tp', family: 'lucena', referenceLabel: 'positive', adjudicationStatus: 'adjudicated', prediction: true },
    { id: 'fp', family: 'lucena', referenceLabel: 'negative', adjudicationStatus: 'adjudicated', prediction: true },
    { id: 'fn', family: 'lucena', referenceLabel: 'positive', adjudicationStatus: 'adjudicated', prediction: false },
    { id: 'tn', family: 'lucena', referenceLabel: 'negative', adjudicationStatus: 'adjudicated', prediction: false },
    { id: 'ambiguous', family: 'lucena', referenceLabel: 'ambiguous', adjudicationStatus: 'adjudicated', prediction: true },
    { id: 'no-prediction', family: 'lucena', referenceLabel: 'positive', adjudicationStatus: 'adjudicated', prediction: null },
    { id: 'pending', family: 'lucena', referenceLabel: 'positive', adjudicationStatus: 'pending', prediction: true },
    { id: 'philidor-tp', family: 'philidor', referenceLabel: 'positive', adjudicationStatus: 'adjudicated', prediction: true },
    { id: 'philidor-tn', family: 'philidor', referenceLabel: 'negative', adjudicationStatus: 'adjudicated', prediction: false },
  ]

  const metrics = calculateRookEndgameFamilyMetrics(records)
  const lucena = metrics.find((item) => item.family === 'lucena')
  const philidor = metrics.find((item) => item.family === 'philidor')
  assert.ok(lucena)
  assert.ok(philidor)
  assert.deepEqual(
    [lucena.truePositive, lucena.falsePositive, lucena.falseNegative, lucena.trueNegative],
    [1, 1, 1, 1],
  )
  assert.equal(lucena.eligible, 4)
  assert.equal(lucena.adjudicated, 5)
  assert.equal(lucena.excludedNoPrediction, 1)
  assert.equal(lucena.excludedAmbiguous, 1)
  assert.equal(lucena.pendingOrUnadjudicated, 1)
  assert.equal(lucena.coverage, 0.8)
  assert.equal(lucena.precision, 0.5)
  assert.equal(lucena.recall, 0.5)
  assert.equal(lucena.specificity, 0.5)
  assert.equal(lucena.accuracy, 0.5)
  assert.equal(lucena.f1, 0.5)
  assert.equal(philidor.precision, 1)
  assert.equal(philidor.recall, 1)
  assert.equal(philidor.accuracy, 1)

  const empty = calculateRookEndgameFamilyMetrics([
    { id: 'ambiguous-only', family: 'philidor', referenceLabel: 'ambiguous', adjudicationStatus: 'adjudicated', prediction: false },
  ])[0]
  assert.equal(empty.precision, null)
  assert.equal(empty.recall, null)
  assert.equal(empty.accuracy, null)
  assert.equal(empty.coverage, null)

  console.log(JSON.stringify({
    label: 'rook endgame family metrics; synthetic confusion-matrix fixtures only',
    scenarios: records.length + 1,
    families: metrics.length,
    validation: 'passed',
  }, null, 2))
} finally {
  await server.close()
}
