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
  const { winPercent } = await server.ssrLoadModule('/src/analysis/winPercent.ts')
  const move = (ply, beforeCp, afterCp) => ({ ply, san: 'e4', beforeCp, afterCp })
  const game = (id, color, moves, errors = []) => ({
    id, opponent: 'test', color, result: 'draw', date: '2026-01-01',
    url: '', timeClass: 'rapid', moves, errors,
  })

  const whiteGame = game('white', 'white', [
    move(0, 0, -200),
    move(2, 0, 0),
    move(4, null, 0),
  ], [
    { ply: 0, san: 'e4', lossCp: 200, category: 'blunder' },
    { ply: 0, san: 'e4', lossCp: 200, category: 'mistake' },
    { ply: 2, san: 'e4', lossCp: 10, category: 'mistake' },
    { ply: 4, san: 'x', lossCp: 0, category: 'blunder' },
  ])
  const blackGame = game('black', 'black', [
    move(1, 200, 0),
  ])
  const result = summarizeDecisionQuality([whiteGame, blackGame, whiteGame])

  assert.equal(result.games, 2, 'duplicate game IDs are counted once')
  assert.equal(result.expectedDecisions, 4)
  assert.equal(result.evaluatedDecisions, 3)
  assert.equal(result.missingEvaluations, 1)
  assert.equal(result.evaluationCoverage, 0.75)
  assert.equal(result.blunders, 1, 'the most severe category is counted once per decision')
  assert.equal(result.mistakes, 1)
  assert.equal(result.inaccuracies, 0)
  assert.ok(Math.abs(result.blundersPer100Decisions - (100 / 3)) < 1e-10)
  assert.ok(Math.abs(result.mistakesPer100Decisions - (100 / 3)) < 1e-10)
  assert.equal(result.byGame[0].blunders, 1)
  assert.equal(result.byGame[0].mistakes, 1)
  assert.equal(result.byGame[0].blunders, 1)

  const expectedWhiteLoss = winPercent(0) - winPercent(-200)
  const expectedBlackLoss = winPercent(0) - winPercent(-200)
  assert.ok(Math.abs(result.byGame[0].meanLossWp - expectedWhiteLoss / 2) < 1e-10)
  assert.ok(Math.abs(result.byGame[1].meanLossWp - expectedBlackLoss) < 1e-10)
  assert.ok(Math.abs(result.meanGameLossWp - (expectedWhiteLoss / 2 + expectedBlackLoss) / 2) < 1e-10,
    'each game mean has equal weight regardless of game length')

  const duplicatePly = summarizeDecisionQuality([game('duplicate-ply', 'white', [
    move(0, 0, -100),
    move(0, 0, -100),
    move(2, 0, 0),
  ])])
  assert.equal(duplicatePly.expectedDecisions, 2, 'duplicate records for one ply are one decision')
  assert.equal(duplicatePly.evaluatedDecisions, 2)

  const empty = summarizeDecisionQuality([])
  assert.equal(empty.games, 0)
  assert.equal(empty.evaluationCoverage, null)
  assert.equal(empty.meanGameLossWp, null)
  assert.equal(empty.blundersPer100Decisions, null)
  assert.equal(empty.mistakesPer100Decisions, null)
  assert.equal(empty.inaccuraciesPer100Decisions, null)

  const noEvaluation = summarizeDecisionQuality([game('none', 'white', [move(0, NaN, 0)])])
  assert.equal(noEvaluation.evaluatedDecisions, 0)
  assert.equal(noEvaluation.byGame[0].meanLossWp, null)
  assert.equal(noEvaluation.byGame[0].blundersPer100Decisions, null)
  assert.equal(noEvaluation.mistakesPer100Decisions, null)
  assert.equal(noEvaluation.inaccuraciesPer100Decisions, null)

  console.log('metrics v2 decision-quality: all assertions passed')
} finally {
  await server.close()
}
