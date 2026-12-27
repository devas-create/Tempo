import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})

try {
  const { calculateEndgameErrorFeatureBreakdown } = await server.ssrLoadModule('/src/analysis/endgameErrorFeatureBreakdown.ts')
  const consensus = (label) => ({ reviewStatus: 'adjudicated', label, reviewerCount: 2, rationale: 'Two independent reviewers validated this reference.' })
  const base = {
    source: 'chesscom', gameFingerprint: 'a'.repeat(64), ply: 40,
    fen: '4k3/8/8/4P3/4K3/8/8/8 b - - 0 1', theme: 'pawn-endgame',
    side: 'black', label: 'uncertain', rationale: 'Awaiting independent review of this position.',
    reviewStatus: 'pending', reviewerCount: 0, detectorPrediction: true,
    sourceGameId: 'private-game', opponent: 'private-opponent', gameDate: '2026-12-01',
  }
  const records = [
    { ...base, id: 'fp-central', detectorPrediction: true, fieldConsensus: consensus('negative') },
    { ...base, id: 'fn-opposition', fen: '8/8/4k3/8/4K3/8/P7/8 w - - 0 1', detectorPrediction: false, fieldConsensus: consensus('positive') },
    { ...base, id: 'correct', detectorPrediction: true, fieldConsensus: consensus('positive') },
    { ...base, id: 'unreviewed', detectorPrediction: true },
    { ...base, id: 'no-prediction', detectorPrediction: null, fieldConsensus: consensus('positive') },
    { ...base, id: 'bishop-opposite', theme: 'bishop-endgame', fen: '2b5/8/8/8/8/8/8/2B1K2k w - - 0 1', detectorPrediction: true, fieldConsensus: consensus('negative') },
  ]
  const groups = calculateEndgameErrorFeatureBreakdown(records)
  const central = groups.find((group) => group.feature === 'king-centralization' && group.value === 'white-closer' && group.errorKind === 'false-positive')
  assert.equal(central?.count, 1)
  assert.equal(central?.examples[0].id, 'fp-central')
  assert.ok(groups.some((group) => group.feature === 'direct-opposition' && group.value === 'present' && group.errorKind === 'false-negative'))
  assert.ok(groups.some((group) => group.feature === 'side-to-move-king-mobility' && group.errorKind === 'false-positive'))
  assert.ok(groups.some((group) => group.theme === 'bishop-endgame' && group.feature === 'single-bishop-color-relation' && group.value === 'opposite'))
  assert.ok(groups.some((group) => group.theme === 'bishop-endgame' && group.feature === 'bishop-pair' && group.value === 'neither'))
  assert.ok(groups.every((group) => group.examples.length <= 2))
  assert.throws(() => calculateEndgameErrorFeatureBreakdown(records, 21), /0 et 20/)
  assert.equal(calculateEndgameErrorFeatureBreakdown(records, 0).every((group) => group.examples.length === 0), true)
  console.log(JSON.stringify({ label: 'endgame error feature breakdown; synthetic fixtures only', scenarios: records.length, groups: groups.length, validation: 'passed' }, null, 2))
} finally {
  await server.close()
}
