import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', optimizeDeps: { noDiscovery: true } })

try {
  const { toFact, computeInstantStats, openingFamily } = await server.ssrLoadModule('/src/analysis/instantStats.ts')

  assert.equal(openingFamily('https://www.chess.com/openings/Sicilian-Defense-Open-2...d6'), 'Sicilian Defense')
  assert.equal(openingFamily('https://www.chess.com/openings/French-Defense-Advance-Variation'), 'French Defense')
  assert.equal(openingFamily(undefined), undefined)
  assert.equal(openingFamily('https://www.chess.com/openings/Italian-Game...4.c3-Nf6'), 'Italian Game')

  const clocks = Array.from({ length: 40 }, (_, ply) => `x {[%clk 0:0${ply % 2 ? 2 : 5}:00]}`).join(' ')
  const game = (end_time, mine, theirs, extra = {}) => ({
    url: `g${end_time}`, end_time, time_class: 'rapid',
    pgn: `[ECOUrl "https://www.chess.com/openings/Italian-Game-3...Bc5"]\n[TimeControl "600"]\n\n${clocks}`,
    white: { username: 'Me', result: mine, rating: 1200 },
    black: { username: 'Other', result: theirs, rating: 1400 },
    ...extra,
  })

  assert.equal(toFact(game(1, 'win', 'resigned'), 'nobody'), null)
  const white = toFact(game(1, 'win', 'checkmated'), ' me ')
  assert.deepEqual([white.color, white.outcome, white.ending, white.opening, white.clockAt20], ['white', 'win', 'checkmated', 'Italian Game', 0.5])
  const black = toFact(game(1, 'win', 'timeout'), 'other')
  assert.deepEqual([black.outcome, black.ending, black.clockAt20], ['loss', 'timeout', 0.2])
  assert.equal(toFact(game(1, 'stalemate', 'stalemate'), 'me').outcome, 'draw')

  const facts = [
    game(1000, 'resigned', 'win'),
    game(1600, 'win', 'timeout', { time_class: 'blitz' }),
    game(2200, 'agreed', 'agreed'),
    game(90000, 'win', 'resigned', { rated: false }),
  ].map((item) => toFact(item, 'me'))

  const all = computeInstantStats(facts)
  assert.deepEqual([all.total.games, all.total.wins, all.total.draws, all.total.losses, all.total.score], [4, 2, 1, 1, 0.625])
  assert.ok(Math.abs(all.total.expected - 1 / (1 + 10 ** 0.5)) < 1e-9)
  assert.deepEqual(all.opponent.map((r) => [r.key, r.games]), [['stronger', 4]])
  assert.deepEqual(all.previous.map((r) => [r.key, r.games]), [['start', 2], ['win', 1], ['loss', 1]])
  assert.deepEqual(all.endings.win, [{ key: 'timeout', games: 1 }, { key: 'resigned', games: 1 }])

  // Le filtre de cadence ne change pas la « partie précédente » : la blitz reste celle d'avant la nulle.
  const rapid = computeInstantStats(facts, (f) => f.timeClass === 'rapid')
  assert.deepEqual(rapid.previous.map((r) => [r.key, r.games]), [['start', 2], ['win', 1]])
  assert.equal(computeInstantStats([]).total.games, 0)

  console.log('Instant stats: all assertions passed')
} finally {
  await server.close()
}
