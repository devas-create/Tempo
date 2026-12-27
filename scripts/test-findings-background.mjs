import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', optimizeDeps: { noDiscovery: true } })

try {
  const { buildFindings } = await server.ssrLoadModule('/src/analysis/findings.ts')
  const row = (key, games, score, expectedGames = games, ratedScore = score) => ({
    key, games, wins: 0, draws: 0, losses: 0, score, expected: 0.5, expectedGames, ratedScore,
  })
  const stats = (color, total) => ({
    total: {
      ...total,
      key: 'all',
      expectedGames: total.expectedGames ?? total.games,
      ratedScore: total.ratedScore ?? total.score,
    },
    color, openings: { white: [], black: [] }, hour: [], weekday: [], previous: [],
    endings: { win: [], draw: [], loss: [{ key: 'timeout', games: 2 }] },
  })

  const clear = buildFindings(stats([row('white', 200, 0.6), row('black', 200, 0.4)], { games: 400, losses: 10, score: 0.5, expected: 0.5 }), null, null)
  assert.deepEqual(clear.map((f) => [f.key, f.tone]), [['black', 'weak'], ['white', 'strong']])
  // Même écart sur de petits groupes, ou écart dû au hasard : rien à affirmer.
  assert.deepEqual(buildFindings(stats([row('white', 20, 0.6), row('black', 20, 0.4)], { games: 40, losses: 10, score: 0.5, expected: 0.5 }), null, null), [])
  assert.deepEqual(buildFindings(stats([row('white', 100, 0.52), row('black', 100, 0.48)], { games: 200, losses: 10, score: 0.5, expected: 0.5 }), null, null), [])

  // Missing ratings must not mix an all-games score with an expected score from a smaller subset.
  const unevenCoverage = buildFindings(stats([
    row('white', 100, 0.8, 40, 0.5),
    row('black', 100, 0.2, 60, 0.5),
  ], { games: 200, losses: 10, score: 0.5, expected: 0.5, expectedGames: 100, ratedScore: 0.5 }), null, null)
  assert.deepEqual(unevenCoverage, [])

  // Real differences on the rated subset remain detectable and report that subset's sample size.
  const ratedDifference = buildFindings(stats([
    row('white', 100, 0.8, 40, 0.8),
    row('black', 100, 0.2, 60, 0.4666666667),
  ], { games: 200, losses: 10, score: 0.5, expected: 0.5, expectedGames: 100, ratedScore: 0.6 }), null, null)
  const whiteFinding = ratedDifference.find((finding) => finding.kind === 'segment' && finding.key === 'white')
  assert.ok(whiteFinding)
  assert.equal(whiteFinding.games, 40)
  assert.equal(whiteFinding.score, 0.8)

  const habits = buildFindings(
    { ...stats([], { games: 100, losses: 40, score: 0.5, expected: 0.5 }), endings: { win: [], draw: [], loss: [{ key: 'timeout', games: 16 }] } },
    { winning: 20, converted: 10 },
    { pressed: { moves: 40, errors: 8 }, thought: { moves: 200, errors: 10 }, fast: { moves: 0, errors: 0 }, games: 10 },
  )
  assert.deepEqual(habits.map((f) => f.kind), ['flag', 'conversion', 'pressure'])

  // File d'analyse : ordre, et sauvegardes simultanées sans perte.
  const { pendingGames } = await server.ssrLoadModule('/src/analysis/backgroundAnalysis.ts')
  assert.deepEqual(pendingGames([{ url: 'a', end_time: 1 }, { url: 'b', end_time: 2 }]).map((g) => g.url), ['b', 'a'])
  const memory = new Map()
  globalThis.localStorage = { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v), removeItem: (k) => memory.delete(k) }
  const { saveGamesAndWait, loadGames } = await server.ssrLoadModule('/src/data/games.ts')
  const game = (id) => ({ id, opponent: 'x', color: 'white', result: 'win', date: '2026-01-01', url: id, timeClass: 'rapid', errors: [] })
  await Promise.all([saveGamesAndWait([game('1')]), saveGamesAndWait([game('2')])])
  assert.deepEqual(loadGames().map((g) => g.id), ['1', '2'])

  console.log('Findings and background queue: all assertions passed')
} finally {
  await server.close()
}
