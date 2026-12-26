import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})

try {
  const { buildThreatExercises } = await server.ssrLoadModule('/src/analysis/threatExercises.ts')
  const game = (fen, id = 'game-1') => ({
    id, opponent: 'Opponent', color: 'white', result: 'draw', date: '', url: '', timeClass: 'blitz',
    errors: [], moves: [{ ply: 1, san: 'Nf3', beforeCp: 0, afterCp: 0, fen }],
  })

  const clearThreat = '7k/1b6/8/8/4Q3/8/8/K2R3N w - - 0 1'
  const drills = buildThreatExercises([game(clearThreat)])
  assert.equal(drills.length, 1, 'one undefended attacked queen should produce a drill')
  assert.equal(drills[0].targetSquare, 'e4')
  assert.equal(drills[0].sourceGameId, 'game-1', 'drill keeps its source game')
  assert.equal(drills[0].sourcePly, 1, 'drill keeps its source half-move')
  assert.ok(drills[0].options.length >= 3)
  assert.ok(drills[0].options.some((option) => option.square === 'e4'))

  const ambiguous = '3r3k/1b6/8/8/4Q3/8/8/K2R3N w - - 0 1'
  assert.equal(buildThreatExercises([game(ambiguous)]).length, 0, 'multiple undefended attacked pieces should be skipped')

  const inCheck = '4r2k/8/8/8/8/8/8/4K3 w - - 0 1'
  assert.equal(buildThreatExercises([game(inCheck)]).length, 0, 'positions where the player is in check are excluded')

  assert.equal(buildThreatExercises([game(clearThreat), game(clearThreat)]).length, 1, 'duplicate positions are removed')
  console.log('threat exercises: all assertions passed')
} finally {
  await server.close()
}
