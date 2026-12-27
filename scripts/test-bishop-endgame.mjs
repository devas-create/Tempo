import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})

try {
  const { analyzeBishopEndgame } = await server.ssrLoadModule('/src/analysis/bishopEndgame.ts')
  const opposite = analyzeBishopEndgame('2b5/8/8/8/8/8/8/2B1K2k w - - 0 1')
  assert.ok(opposite)
  assert.equal(opposite.white.count, 1)
  assert.equal(opposite.white.darkSquares, 1)
  assert.equal(opposite.black.lightSquares, 1)
  assert.equal(opposite.singleBishopsOnOppositeColors, true)
  assert.equal(opposite.singleBishopsOnSameColor, false)

  const same = analyzeBishopEndgame('5b2/8/8/8/8/8/8/2B1K2k w - - 0 1')
  assert.ok(same)
  assert.equal(same.singleBishopsOnSameColor, true)
  assert.equal(same.singleBishopsOnOppositeColors, false)

  const pair = analyzeBishopEndgame('2b5/8/8/8/8/8/8/1BB1K2k w - - 0 1')
  assert.ok(pair)
  assert.equal(pair.white.count, 2)
  assert.equal(pair.white.hasBishopPair, true)
  assert.equal(pair.singleBishopsOnOppositeColors, null)

  const oneComplex = analyzeBishopEndgame('2b5/8/8/8/8/8/8/1B2K2k w - - 0 1')
  assert.ok(oneComplex)
  assert.equal(oneComplex.white.hasBishopPair, false)
  assert.equal(oneComplex.black.hasBishopPair, false)

  assert.equal(analyzeBishopEndgame('4k3/8/8/8/8/8/P7/4K3 w - - 0 1'), null)
  assert.equal(analyzeBishopEndgame('invalid fen'), null)
  console.log(JSON.stringify({ label: 'bishop endgame color-complex analysis; synthetic fixtures only', scenarios: 6, validation: 'passed' }, null, 2))
} finally {
  await server.close()
}
