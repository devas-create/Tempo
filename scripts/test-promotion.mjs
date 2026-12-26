import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { Chess } from 'chess.js'

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})

try {
  const { isPromotionMove, PROMOTION_PIECES } = await server.ssrLoadModule('/src/chess/promotion.ts')
  const whiteFen = '4k3/P7/8/8/8/8/8/4K3 w - - 0 1'
  const blackFen = '4k3/8/8/8/8/8/7p/4K3 b - - 0 1'

  assert.equal(isPromotionMove(whiteFen, 'a7', 'a8'), true, 'white pawn promotes on rank 8')
  assert.equal(isPromotionMove(blackFen, 'h2', 'h1'), true, 'black pawn promotes on rank 1')
  assert.equal(isPromotionMove(whiteFen, 'e1', 'e2'), false, 'king move is not a promotion')
  assert.equal(isPromotionMove(whiteFen, 'a7', 'a6'), false, 'pawn move before last rank is not a promotion')
  assert.equal(isPromotionMove(whiteFen, 'a7', 'b8'), false, 'illegal promotion destination is rejected')
  assert.deepEqual(PROMOTION_PIECES, ['q', 'r', 'b', 'n'])

  for (const promotion of PROMOTION_PIECES) {
    const game = new Chess(whiteFen)
    const move = game.move({ from: 'a7', to: 'a8', promotion })
    assert.equal(move.promotion, promotion, `selected ${promotion} is applied`)
    assert.equal(game.get('a8').type, promotion, `selected ${promotion} appears on board`)
  }

  console.log('Promotion selection checks: 14 assertions passed')
} finally {
  await server.close()
}
