import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})

try {
  const { computeMetrics, gameAccuracy, moveAccuracy, opponentAccuracy } = await server.ssrLoadModule('/src/analysis/metrics.ts')
  const { winPercent } = await server.ssrLoadModule('/src/analysis/winPercent.ts')

  const move = (ply, beforeCp = 0, afterCp = beforeCp) => ({
    ply,
    san: 'e4',
    beforeCp,
    afterCp,
  })
  const game = (moves, errors = []) => ({
    id: 'game',
    opponent: 'Opponent',
    color: 'white',
    result: 'win',
    date: '2026-12-01T00:00:00.000Z',
    url: 'game',
    timeClass: 'rapid',
    moves,
    errors,
  })
  const domain = (metrics, key) => metrics.domains.find((item) => item.key === key)

  // Accuracy is derived from the loss in win probability, not raw centipawns.
  const neutral = move(0, 0, 0)
  assert.ok(Math.abs(moveAccuracy(winPercent(0), winPercent(0)) - 100) < 0.001)
  assert.equal(
    gameAccuracy(game([neutral, move(2, 600, 400)])),
    Math.round((100 + moveAccuracy(winPercent(600), winPercent(400))) / 2),
  )

  // Phase fallback for legacy records without FEN is based on the ply number.
  const phaseMetrics = computeMetrics([game([move(0), move(10), move(25)])])
  assert.equal(domain(phaseMetrics, 'opening').sampleSize, 1)
  assert.equal(domain(phaseMetrics, 'middlegame').sampleSize, 1)
  assert.equal(domain(phaseMetrics, 'endgame').sampleSize, 1)

  // Blunder-free move rate: one distinct blunder among 25 observed moves = 96%.
  const twentyFiveMoves = Array.from({ length: 25 }, (_, index) => move(index * 2))
  const blunderMetrics = computeMetrics([
    game(twentyFiveMoves, [
      { ply: 0, san: 'e4', lossCp: 500, category: 'blunder' },
      { ply: 0, san: 'e4', lossCp: 500, category: 'blunder' },
    ]),
  ])
  assert.equal(domain(blunderMetrics, 'antiblunder').sampleSize, 25)
  assert.equal(domain(blunderMetrics, 'antiblunder').score, 96)
  assert.equal(blunderMetrics.decisionQuality.blunders, 1)
  assert.equal(blunderMetrics.decisionQuality.blundersPer100Decisions, 4)
  const oneInTen = computeMetrics([game(
    Array.from({ length: 10 }, (_, index) => move(index * 2)),
    [{ ply: 0, san: 'e4', lossCp: 500, category: 'blunder' }],
  )])
  assert.equal(domain(oneInTen, 'antiblunder').score, 90)

  // Conversion counts winning positions, then checks whether the move lost 5+ win-probability points.
  const conversionMoves = Array.from({ length: 25 }, (_, index) =>
    move(index * 2, 600, index === 24 ? 400 : 600),
  )
  const conversionMetrics = computeMetrics([game(conversionMoves)])
  assert.equal(domain(conversionMetrics, 'conversion').sampleSize, 25)
  assert.equal(domain(conversionMetrics, 'conversion').score, 96)

  // Recovery is the accuracy of the next player decision after a 10+ point loss.
  const recoveryMetrics = computeMetrics([game([
    move(0, 600, -100),
    move(2, -100, -100),
  ])])
  assert.equal(domain(recoveryMetrics, 'recovery').sampleSize, 1)
  assert.equal(domain(recoveryMetrics, 'recovery').score, 100)

  // Tactics remains explicitly unmeasured rather than borrowing general accuracy.
  assert.equal(domain(phaseMetrics, 'tactics').sampleSize, 0)
  assert.equal(domain(phaseMetrics, 'tactics').score, null)

  // Domains without exploitable observations are null, never a fake fallback score.
  const emptyMetrics = computeMetrics([])
  assert.equal(emptyMetrics.decisionQuality.evaluationCoverage, null)
  assert.equal(emptyMetrics.decisionQuality.meanGameLossWp, null)
  for (const key of ['opening', 'middlegame', 'endgame', 'tactics', 'antiblunder', 'conversion', 'recovery', 'consistency']) {
    assert.equal(domain(emptyMetrics, key).score, null, `${key} without data must have a null score`)
  }
  const noEndgame = computeMetrics([game([move(0, 600, 600), move(2, 600, 600)])])
  assert.equal(domain(noEndgame, 'endgame').score, null, 'a phase without moves does not inherit a fake score')

  // Opponent accuracy uses both-camp analysis when available, null otherwise.
  const analyzedPly = (ply, color, beforeCp, afterCp) => ({
    ply, color, san: 'e4', fen: 'fen', beforeCp, afterCp, lossCp: 0, dropWinPct: 0, category: null, bestMate: null, afterMate: null,
  })
  const legacyGame = game([move(0, 0, 0)])
  assert.equal(opponentAccuracy(legacyGame), null, 'without both-camp analysis there is no opponent accuracy')
  const bothCampGame = {
    ...game([move(0, 0, 0)]),
    allMoves: [
      analyzedPly(0, 'white', 0, 0),
      analyzedPly(1, 'black', 0, 400),
    ],
  }
  const oppAcc = opponentAccuracy(bothCampGame)
  assert.ok(oppAcc !== null && oppAcc < 100, 'opponent accuracy reflects the opponent blunder')
  assert.equal(
    opponentAccuracy({ ...bothCampGame, allMoves: [analyzedPly(0, 'white', 0, 0)] }),
    null,
    'without opponent plies there is no opponent accuracy',
  )
  assert.equal(computeMetrics([legacyGame]).opponentAccuracy, null)
  assert.ok(Number.isFinite(computeMetrics([bothCampGame]).opponentAccuracy))

  console.log('metric contract assertions passed')
} finally {
  await server.close()
}
