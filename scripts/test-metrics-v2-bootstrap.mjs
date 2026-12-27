import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})

try {
  const { summarizeDecisionQuality } = await server.ssrLoadModule('/src/analysis/metricsV2.ts')
  const move = (ply, beforeCp, afterCp) => ({ ply, san: 'e4', beforeCp, afterCp })
  const game = (id, index) => ({
    id, opponent: 'test', color: 'white', result: 'draw', date: '2026-01-01',
    url: '', timeClass: 'rapid',
    moves: [move(0, 0, -(index % 8) * 80)],
    errors: index % 4 === 0
      ? [{ ply: 0, san: 'e4', lossCp: 100, category: 'blunder' }]
      : index % 3 === 0
        ? [{ ply: 0, san: 'e4', lossCp: 50, category: 'mistake' }]
        : [],
  })

  const games = Array.from({ length: 24 }, (_, index) => game(`game-${index}`, index))
  const result = summarizeDecisionQuality(games)
  assert.equal(result.games, 24)
  assert.equal(result.meanGameLossWpInterval?.method, 'game-cluster-bootstrap')
  assert.equal(result.meanGameLossWpInterval?.games, 24)
  assert.equal(result.meanGameLossWpInterval?.resamples, 2000)
  assert.ok(result.meanGameLossWpInterval.lower <= result.meanGameLossWpInterval.upper)
  assert.ok(result.blundersPer100DecisionsInterval.lower <= result.blundersPer100DecisionsInterval.upper)
  assert.ok(result.mistakesPer100DecisionsInterval.lower <= result.mistakesPer100DecisionsInterval.upper)
  assert.ok(result.inaccuraciesPer100DecisionsInterval.lower <= result.inaccuraciesPer100DecisionsInterval.upper)

  const repeated = summarizeDecisionQuality(games)
  assert.deepEqual(repeated.meanGameLossWpInterval, result.meanGameLossWpInterval,
    'the same corpus must produce reproducible bootstrap intervals')
  assert.deepEqual(repeated.blundersPer100DecisionsInterval, result.blundersPer100DecisionsInterval)

  const smallSample = summarizeDecisionQuality(games.slice(0, 19))
  assert.equal(smallSample.meanGameLossWpInterval, null,
    'uncertainty intervals must be withheld below 20 independent games')
  assert.equal(smallSample.blundersPer100DecisionsInterval, null)

  const noEvaluations = summarizeDecisionQuality(games.map((item) => ({
    ...item, moves: [move(0, Number.NaN, 0)], errors: [],
  })))
  assert.equal(noEvaluations.meanGameLossWpInterval, null)
  assert.equal(noEvaluations.blundersPer100DecisionsInterval, null)

  console.log('metrics v2 game-cluster bootstrap: all assertions passed')
} finally {
  await server.close()
}
