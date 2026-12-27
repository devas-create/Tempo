import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', optimizeDeps: { noDiscovery: true } })

try {
  const { computeDeepStats } = await server.ssrLoadModule('/src/analysis/deepStats.ts')
  const { gameAccuracy } = await server.ssrLoadModule('/src/analysis/metrics.ts')
  const game = (id, color, result, allCp, extra = {}) => ({ id, color, result, allCp, opponent: 'x', date: `2026-01-0${id}`, moves: [], errors: [], ...extra })

  const stats = computeDeepStats([
    game(1, 'white', 'win', [0, 600, 700, 900]),
    game(2, 'white', 'loss', [0, 600, 700, -900, -900]),
    game(3, 'black', 'draw', [0, 600, 700, 0]),
    game(4, 'white', 'loss', [0, 900, 0, -100]), // pic isolé : pas un avantage
    game(5, 'black', 'win', undefined),
  ])
  assert.equal(stats.games, 4)
  assert.deepEqual([stats.winning, stats.converted, stats.wasted.map((g) => [g.id, g.ply])], [2, 1, [[2, 1]]])
  assert.deepEqual([stats.losing, stats.saved, stats.rescued.map((g) => g.id)], [2, 1, [3]])
  assert.equal(computeDeepStats([]).accuracy, null)

  // Une gaffe au milieu de bons coups pèse plus que dans une moyenne simple.
  const moves = [0, 2, 4, 6].map((ply) => ({ ply, san: 'x', beforeCp: 0, afterCp: ply === 4 ? -800 : 0 }))
  const curve = [0, 0, 0, 0, 0, -800, -800, -800]
  const simple = gameAccuracy(game(1, 'white', 'loss', undefined, { moves }))
  const weighted = gameAccuracy(game(1, 'white', 'loss', curve, { moves }))
  assert.ok(weighted < simple, `${weighted} < ${simple}`)
  assert.equal(gameAccuracy(game(1, 'white', 'win', [0, 0, 0], { moves: moves.slice(0, 2).map((m) => ({ ...m, ply: m.ply / 2 })) })), 100)

  // La gaffe adverse pèse sur la précision de l'adversaire, pas sur la mienne.
  const { curveAccuracy } = await server.ssrLoadModule('/src/analysis/metrics.ts')
  assert.equal(curveAccuracy([0, 0, 900], [0], 'white'), 100)
  assert.ok(curveAccuracy([0, 0, 900], [1], 'black') < 20)

  console.log('Deep stats: all assertions passed')
} finally {
  await server.close()
}
