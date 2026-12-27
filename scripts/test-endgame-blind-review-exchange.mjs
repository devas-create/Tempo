import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})

try {
  const { createBlindReviewPacket, importBlindReviewResponse } =
    await server.ssrLoadModule('/src/analysis/endgameBlindReviewExchange.ts')

  const candidate = {
    id: 'eg-position-1',
    fen: '8/8/8/4k3/8/4K3/4P3/8 w - - 0 1',
    theme: 'pawn-endgame',
    side: 'white',
    ply: 42,
    playedSan: 'Kf3',
    detectorPrediction: true,
    label: 'positive',
    rationale: 'Previously annotated rationale that must not be exported.',
    sourceGameId: 'private-game-id',
    opponent: 'PrivateOpponent',
    gameDate: '2026.01.01',
    reviewStatus: 'reviewed',
    reviewerCount: 1,
  }
  const packet = createBlindReviewPacket([candidate], 'batch-2026-01')
  assert.equal(packet.positions.length, 1)
  const serialized = JSON.stringify(packet)
  for (const secret of ['detectorPrediction', 'positive', 'Previously annotated', 'private-game-id', 'PrivateOpponent', '2026.01.01']) {
    assert.equal(serialized.includes(secret), false, `blind packet leaked ${secret}`)
  }

  const response = {
    format: 'tempo-blind-endgame-response',
    version: 1,
    packetId: packet.packetId,
    reviewerId: 'reviewer-b',
    decisions: [{
      positionId: 'eg-position-1',
      label: 'negative',
      rationale: 'The kings are not in direct opposition on the same rank or file.',
    }],
  }
  const imported = importBlindReviewResponse(packet, response)
  assert.equal(imported.reviewerId, 'reviewer-b')
  assert.equal(imported.votesByPosition['eg-position-1'].label, 'negative')

  assert.throws(() => importBlindReviewResponse(packet, { ...response, packetId: 'another-batch' }), /correspond/)
  assert.throws(() => importBlindReviewResponse(packet, { ...response, reviewerId: 'bad id' }), /correspond/)
  assert.throws(() => importBlindReviewResponse(packet, { ...response, decisions: [] }), /exactement/)
  assert.throws(() => importBlindReviewResponse(packet, { ...response, decisions: [{ ...response.decisions[0], positionId: 'unknown' }] }), /invalide/)
  assert.throws(() => importBlindReviewResponse(packet, { ...response, decisions: [response.decisions[0], response.decisions[0]] }), /dupliquée/)
  assert.throws(() => importBlindReviewResponse(packet, { ...response, decisions: [{ ...response.decisions[0], rationale: 'short' }] }), /invalide/)
  assert.throws(() => createBlindReviewPacket([candidate, candidate], 'batch-2026-01'), /dupliquée/)

  console.log(JSON.stringify({
    label: 'blind endgame review exchange contract; synthetic validation only',
    scenarios: 9,
    validation: 'passed',
  }, null, 2))
} finally {
  await server.close()
}
