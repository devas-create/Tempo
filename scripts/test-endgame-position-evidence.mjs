import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})

try {
  const { describeEndgamePosition } = await server.ssrLoadModule('/src/analysis/endgamePositionEvidence.ts')
  const ordinary = describeEndgamePosition('4k3/8/8/4P3/4K3/8/8/8 b - - 0 1')
  assert.ok(ordinary)
  assert.equal(ordinary.endgameType, 'pawn-endgame')
  assert.equal(ordinary.sideToMove, 'black')
  assert.equal(ordinary.material.white.p, 1)
  assert.equal(ordinary.material.black.p, 0)
  assert.equal(ordinary.kings.white.square, 'e4')
  assert.equal(ordinary.kings.white.legalMoves, null)
  assert.ok(typeof ordinary.kings.black.legalMoves === 'number')
  assert.equal(ordinary.directOpposition, null)
  assert.equal(ordinary.bishopProfile, null)

  const opposition = describeEndgamePosition('8/8/4k3/8/4K3/8/P7/8 w - - 0 1')
  assert.ok(opposition)
  assert.deepEqual(opposition.directOpposition, { holder: 'black', axis: 'file' })
  assert.equal(opposition.kings.white.legalMoves, 5)
  assert.equal(opposition.kings.black.legalMoves, null)

  const bishopEnding = describeEndgamePosition('2b5/8/8/8/8/8/8/2B1K2k w - - 0 1')
  assert.ok(bishopEnding?.bishopProfile)
  assert.equal(bishopEnding.bishopProfile.singleBishopsOnOppositeColors, true)
  assert.equal(bishopEnding.bishopProfile.white.darkSquares, 1)
  assert.equal(bishopEnding.bishopProfile.black.lightSquares, 1)

  assert.equal(describeEndgamePosition('not a fen'), null)
  assert.equal(describeEndgamePosition('8/8/8/8/8/8/8/4K2k w - - 0 1'), null)
  console.log(JSON.stringify({ label: 'endgame position evidence; synthetic fixtures only', scenarios: 5, validation: 'passed' }, null, 2))
} finally {
  await server.close()
}
