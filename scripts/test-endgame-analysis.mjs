import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', optimizeDeps: { noDiscovery: true } })

try {
  const { classifyEndgame, analyzeKingActivity, detectDirectOpposition } = await server.ssrLoadModule('/src/analysis/endgameAnalysis.ts')

  const pawn = '8/8/8/8/3k4/8/P3K3/8 w - - 0 1'
  const rook = '8/8/8/8/3k4/8/4K2R/8 w - - 0 1'
  const bishop = '8/8/8/8/3k4/8/4K2B/8 w - - 0 1'
  const knight = '8/8/8/8/3k4/8/4K2N/8 w - - 0 1'
  const queen = '8/8/8/8/3k4/8/4K2Q/8 w - - 0 1'
  const mixed = '8/8/8/8/3k4/8/4K2R/7B w - - 0 1'

  assert.equal(classifyEndgame(pawn)?.type, 'pawn-endgame')
  assert.equal(classifyEndgame(rook)?.type, 'rook-endgame')
  assert.equal(classifyEndgame(bishop)?.type, 'bishop-endgame')
  assert.equal(classifyEndgame(knight)?.type, 'knight-endgame')
  assert.equal(classifyEndgame(queen)?.type, 'queen-endgame')
  assert.equal(classifyEndgame(mixed), null, 'do not force mixed rook/minor material into a simple class')
  assert.equal(classifyEndgame('not a FEN'), null)

  const activity = analyzeKingActivity(pawn)
  assert.equal(activity?.length, 2)
  assert.equal(activity?.[0].color, 'white')
  assert.equal(activity?.[0].square, 'e2')
  assert.ok(Number.isInteger(activity?.[0].centerDistance))
  assert.ok(Number.isInteger(activity?.[0].legalMoves))
  assert.equal(activity?.[1].legalMoves, null, 'do not mistake the inactive king for a king with no legal moves')
  assert.equal(analyzeKingActivity('not a FEN'), null)

  const whiteToMove = '8/8/8/8/4k3/8/4K3/8 w - - 0 1'
  const blackToMove = '8/8/8/8/4k3/8/4K3/8 b - - 0 1'
  assert.deepEqual(detectDirectOpposition(whiteToMove), {
    holder: 'black', sideToMove: 'white', whiteKing: 'e2', blackKing: 'e4', axis: 'file',
  })
  assert.equal(detectDirectOpposition(blackToMove)?.holder, 'white')
  assert.equal(detectDirectOpposition('8/8/8/8/3k4/8/4K3/8 w - - 0 1'), null, 'diagonal opposition is not direct opposition')
  assert.equal(detectDirectOpposition('not a FEN'), null)

  console.log('Endgame analysis: all assertions passed')
} finally {
  await server.close()
}
