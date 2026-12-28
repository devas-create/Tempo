import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})

const forkFen = '8/4q3/1k6/8/8/2N5/8/K7 w - - 0 1'
const quietFen = '4k3/8/8/8/8/8/4R3/4K3 w - - 0 1'

try {
  const { buildTacticalFieldCandidates, mergeTacticalFieldCandidates, isTacticalFieldCandidate } =
    await server.ssrLoadModule('/src/analysis/tacticalFieldReview.ts')
  const {
    createTacticalBlindReviewPacket,
    createTacticalBlindReviewResponseTemplate,
    importTacticalBlindReviewResponse,
  } = await server.ssrLoadModule('/src/analysis/tacticalBlindReviewExchange.ts')
  const { resolveFieldReviewConsensus } = await server.ssrLoadModule('/src/analysis/endgameReviewConsensus.ts')

  const games = [
    {
      id: 'private-game-1',
      url: 'https://chess.example/private-game-1',
      color: 'white',
      allMoves: [
        { ply: 0, color: 'white', fen: forkFen, san: 'Nc3', bestUci: 'c3d5' },
        { ply: 2, color: 'white', fen: quietFen, san: 'Re3', bestUci: 'e2e3' },
        { ply: 1, color: 'black', fen: forkFen.replace(' w ', ' b '), san: '...', bestUci: 'e7e6' },
      ],
    },
    {
      id: 'private-game-2',
      url: 'https://chess.example/private-game-2',
      color: 'white',
      allMoves: [{ ply: 4, color: 'white', fen: forkFen, san: 'Nc3', bestUci: 'c3d5' }],
    },
  ]

  const candidates = await buildTacticalFieldCandidates(games, 10)
  assert.equal(candidates.length, 2)
  assert.equal(candidates.filter((item) => item.detectorPrediction).length, 1)
  assert.ok(candidates.every(isTacticalFieldCandidate))
  assert.ok(candidates.every((item) => !JSON.stringify(item).includes('private-game')))
  assert.ok(candidates.every((item) => !JSON.stringify(item).includes('chess.example')))
  assert.equal(candidates.find((item) => item.detectorPrediction).candidateMoveSan, 'Nd5+')
  assert.deepEqual(await buildTacticalFieldCandidates(games, 10), candidates)
  assert.equal(isTacticalFieldCandidate({ ...candidates[0], fen: 'not a FEN' }), false)
  assert.equal(isTacticalFieldCandidate({ ...candidates[0], candidateMoveUci: 'a1a8' }), false)

  const reviewExport = createTacticalBlindReviewPacket(candidates, 'tempo-fork-test')
  const packet = reviewExport.packet
  const packetText = JSON.stringify(packet)
  assert.ok(!packetText.includes('detectorPrediction'))
  assert.ok(!packetText.includes('gameFingerprint'))
  assert.ok(!packetText.includes('private-game'))
  assert.ok(!packetText.includes('chess.example'))
  assert.ok(packet.positions.every((position) => !candidates.some((candidate) => candidate.id === position.id)))
  assert.equal(Object.keys(reviewExport.candidateIdsByPositionId).length, candidates.length)

  const response = createTacticalBlindReviewResponseTemplate(packet)
  response.reviewerId = 'reviewer-a'
  response.decisions.forEach((decision) => {
    decision.label = 'positive'
    decision.rationale = 'The candidate move creates a meaningful knight fork in this position.'
  })
  const imported = importTacticalBlindReviewResponse(packet, response)
  assert.equal(imported.reviewerId, 'reviewer-a')
  assert.equal(Object.keys(imported.votesByPosition).length, 2)

  assert.throws(() => importTacticalBlindReviewResponse(packet, {
    ...response,
    decisions: response.decisions.slice(1),
  }), /exactement une décision/)
  assert.throws(() => importTacticalBlindReviewResponse(packet, {
    ...response,
    packetId: 'other-packet',
  }), /ne correspond pas/)
  assert.throws(() => createTacticalBlindReviewPacket(candidates, 'x'), /Identifiant/)

  const reviewed = candidates.map((item) => {
    const positionId = Object.entries(reviewExport.candidateIdsByPositionId)
      .find(([, candidateId]) => candidateId === item.id)?.[0]
    assert.ok(positionId)
    const votes = [imported.votesByPosition[positionId]]
    return { ...item, independentVotes: votes, fieldConsensus: resolveFieldReviewConsensus(votes) }
  })
  const merged = mergeTacticalFieldCandidates(candidates, reviewed)
  assert.equal(merged.length, 2)
  assert.ok(merged.every((item) => item.independentVotes?.length === 1))
  assert.ok(merged.every(isTacticalFieldCandidate))
  assert.equal(isTacticalFieldCandidate({
    ...reviewed[0],
    fieldConsensus: { ...reviewed[0].fieldConsensus, label: 'negative' },
  }), false)

  console.log('tactical field review: all assertions passed')
} finally {
  await server.close()
}
