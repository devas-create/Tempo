import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})

try {
  const {
    buildEndgameFieldCandidates,
    mergeFieldReviewCandidates,
    toExportableFieldRecords,
    isValidFieldRationale,
    isEndgameFieldCandidate,
  } = await server.ssrLoadModule('/src/analysis/endgameFieldReview.ts')

  const games = [
    {
      id: 'game-1',
      url: 'https://www.chess.com/game/live/123456',
      opponent: 'private-opponent',
      date: '2026-12-01',
      allMoves: [
        { ply: 71, color: 'white', san: 'e5', fen: '4k3/8/8/4P3/4K3/8/8/8 b - - 0 1', playedUci: 'e4e5', bestSan: 'Kd5', bestUci: 'e8d7', beforeCp: 24, afterCp: 12, lossCp: 12, depth: 18 },
        { ply: 72, color: 'black', san: 'Kd7', fen: '4k3/8/8/4P3/4K3/8/8/8 w - - 1 2' },
        { ply: 73, color: 'white', san: 'Re2', fen: '4k3/8/8/8/4K3/8/4R3/8 b - - 0 1' },
      ],
    },
    {
      id: 'game-2',
      url: 'https://www.chess.com/game/live/789012',
      opponent: 'another-private-opponent',
      date: '2026-12-02',
      allMoves: [
        { ply: 81, color: 'black', san: 'Kf6', fen: '8/8/5k2/8/4K3/8/4P3/8 w - - 0 1' },
      ],
    },
  ]

  const candidates = await buildEndgameFieldCandidates(games, 20)
  assert.ok(candidates.length > 0)
  assert.ok(candidates.some((item) => item.theme === 'pawn-endgame' && item.detectorPrediction === true))
  assert.ok(candidates.some((item) => item.theme === 'rook-endgame' && item.detectorPrediction === true))
  assert.ok(candidates.some((item) => item.theme === 'opposition' && item.detectorPrediction === false))
  assert.ok(candidates.every((item) => /^[a-f0-9]{64}$/.test(item.gameFingerprint)))
  assert.ok(candidates.every((item) => item.reviewStatus === 'pending' && item.reviewerCount === 0))
  assert.ok(candidates.every((item) => !('url' in item)))
  assert.ok(candidates.every((item) => !('pgn' in item)))
  assert.ok(candidates.some((item) => item.playedSan === 'e5' && item.bestSan === 'Kd5' && item.lossCp === 12))
  for (const theme of new Set(candidates.map((item) => item.theme))) {
    const sample = candidates.filter((item) => item.theme === theme)
    assert.ok(sample.length <= 20)
    assert.ok(sample.filter((item) => item.detectorPrediction === true).length <= 10)
    assert.ok(sample.filter((item) => item.detectorPrediction === false).length <= 10)
  }
  assert.equal(candidates.some((item) => item.opponent === 'private-opponent'), true)

  const first = candidates[0]
  const reviewed = { ...first, label: 'positive', rationale: 'The motif is clearly present in this exact position.', reviewStatus: 'reviewed', reviewerCount: 1 }
  const staleSaved = { ...first, id: 'eg-preserved-from-earlier-sample', reviewStatus: 'reviewed', reviewerCount: 1 }
  const merged = mergeFieldReviewCandidates(candidates, [reviewed, staleSaved])
  assert.equal(merged.find((item) => item.id === first.id)?.reviewStatus, 'reviewed')
  assert.ok(merged.some((item) => item.id === staleSaved.id), 'older saved annotations must survive a new extraction')
  const exported = toExportableFieldRecords(merged)
  assert.equal(exported.length, 2)
  assert.equal(exported[0].reviewerCount, 1)
  assert.equal(typeof exported[0].detectorPrediction, 'boolean')
  assert.ok(exported.some((item) => item.playedSan === 'e5' && item.bestSan === 'Kd5'))
  assert.ok(!('sourceGameId' in exported[0]))
  assert.ok(!('opponent' in exported[0]))
  assert.ok(!('gameDate' in exported[0]))
  assert.equal(isValidFieldRationale('Too short'), false)
  assert.equal(isValidFieldRationale('This explains the chess position in sufficient detail.'), true)
  const independentVote = { reviewerId: 'reviewer-b', label: 'positive', rationale: 'The exact position confirms the motif clearly.' }
  const consensus = { reviewStatus: 'adjudicated', label: 'positive', reviewerCount: 2, rationale: 'reviewer-a: first independent review\\nreviewer-b: second independent review' }
  assert.equal(isEndgameFieldCandidate({ ...reviewed, independentVotes: [independentVote], fieldConsensus: consensus }), true)
  const validAdjudication = { reviewerId: 'arbiter-c', label: 'negative', rationale: 'The exact position disproves the motif for this side to move.' }
  assert.equal(isEndgameFieldCandidate({ ...reviewed, independentVotes: [independentVote], fieldConsensus: consensus, fieldAdjudication: validAdjudication }), true)
  const auditExport = toExportableFieldRecords([{ ...reviewed, independentVotes: [independentVote], fieldConsensus: consensus, fieldAdjudication: validAdjudication }])[0]
  assert.equal(auditExport.independentVotes[0].reviewerId, 'reviewer-b')
  assert.equal(auditExport.fieldAdjudication.reviewerId, 'arbiter-c')
  assert.equal(auditExport.fieldConsensus.reviewStatus, 'adjudicated')
  assert.equal(isEndgameFieldCandidate({ ...reviewed, independentVotes: [independentVote], fieldAdjudication: { ...validAdjudication, reviewerId: independentVote.reviewerId } }), false)
  assert.equal(isEndgameFieldCandidate({ ...reviewed, independentVotes: [independentVote, independentVote] }), false)
  assert.equal(isEndgameFieldCandidate({ ...reviewed, independentVotes: [{ ...independentVote, reviewerId: 'bad id' }] }), false)

  await assert.rejects(() => buildEndgameFieldCandidates(games, 0), /taille de l’échantillon/)
  console.log(JSON.stringify({
    label: 'real-game candidate extraction contract; synthetic fixtures only',
    candidates: candidates.length,
    themes: [...new Set(candidates.map((item) => item.theme))],
    validation: 'passed',
  }, null, 2))
} finally {
  await server.close()
}
