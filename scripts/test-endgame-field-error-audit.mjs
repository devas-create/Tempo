import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})

try {
  const { calculateEndgameFieldErrorAudit } = await server.ssrLoadModule('/src/analysis/endgameFieldErrorAudit.ts')
  const consensus = (label) => ({ reviewStatus: 'adjudicated', label, reviewerCount: 2, rationale: 'Two independent reviewers validated this reference.' })
  const base = {
    source: 'chesscom', gameFingerprint: 'a'.repeat(64), ply: 40,
    fen: '4k3/8/8/4P3/4K3/8/8/8 b - - 0 1', theme: 'pawn-endgame',
    side: 'black', label: 'uncertain', rationale: 'Awaiting independent review of this position.',
    reviewStatus: 'pending', reviewerCount: 0, detectorPrediction: false,
    sourceGameId: 'private-game', opponent: 'private-opponent', gameDate: '2026-12-01',
  }
  const records = [
    { ...base, id: 'fp-pawns-black', detectorPrediction: true, fieldConsensus: consensus('negative') },
    { ...base, id: 'fn-pawns-black', detectorPrediction: false, fieldConsensus: consensus('positive') },
    { ...base, id: 'tp', detectorPrediction: true, fieldConsensus: consensus('positive') },
    { ...base, id: 'tn', detectorPrediction: false, fieldConsensus: consensus('negative') },
    { ...base, id: 'unreviewed', detectorPrediction: true },
    { ...base, id: 'no-prediction', detectorPrediction: null, fieldConsensus: consensus('positive') },
    { ...base, id: 'rook-fp', fen: '4k3/8/8/8/4K3/8/8/R7 w - - 0 1', detectorPrediction: true, fieldConsensus: consensus('negative') },
    { ...base, id: 'white-fn', fen: '4k3/8/8/4P3/4K3/8/8/8 w - - 0 1', detectorPrediction: false, fieldConsensus: consensus('positive') },
  ]
  const groups = calculateEndgameFieldErrorAudit(records)
  assert.equal(groups.length, 3)
  const pawnBlack = groups.find((group) => group.positionProfile === 'pawn-only' && group.sideToMove === 'black' && group.errorKind === 'false-positive')
  assert.equal(pawnBlack.count, 1)
  assert.equal(pawnBlack.examples[0].id, 'fp-pawns-black')
  assert.ok(groups.some((group) => group.positionProfile === 'rook-only' && group.errorKind === 'false-positive'))
  assert.ok(groups.some((group) => group.sideToMove === 'white' && group.errorKind === 'false-negative'))
  assert.throws(() => calculateEndgameFieldErrorAudit(records, 21), /0 et 20/)
  assert.equal(calculateEndgameFieldErrorAudit(records, 0).every((group) => group.examples.length === 0), true)
  console.log(JSON.stringify({ label: 'endgame detector error audit; synthetic fixtures only', scenarios: records.length, groups: groups.length, validation: 'passed' }, null, 2))
} finally {
  await server.close()
}
