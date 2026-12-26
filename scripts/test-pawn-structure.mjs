import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
})

try {
  const { summarizePawnStructure } = await server.ssrLoadModule('/src/analysis/pawnStructure.ts')
  const game = (fen, color = 'white', id = 'game') => ({
    id, opponent: 'Opponent', color, result: 'draw', date: '2026-12-01',
    url: id, timeClass: 'rapid', moves: [{ ply: 0, san: 'e4', beforeCp: 0, afterCp: 0, fen }], errors: [],
  })

  // White doubled pawns on the e-file, an isolated a-pawn, and a passed h-pawn.
  const doubledIsolatedPassed = 'rnbqkbnr/pppp1ppp/8/8/4P3/P7/1PP1PPPP/RNBQKBNR w KQkq - 0 1'
  const profile = summarizePawnStructure([game(doubledIsolatedPassed)])
  assert.equal(profile.gamesObserved, 1)
  assert.equal(profile.gamesWithDoubledPawns, 0)
  assert.equal(profile.gamesWithIsolatedPawns, 1)
  assert.equal(profile.gamesWithPassedPawns, 1)

  // Two white pawns on one file are counted as a doubled file.
  const doubled = 'rnbqkbnr/pppppppp/8/8/8/4P3/4P3/RNBQKBNR w KQkq - 0 1'
  const doubledProfile = summarizePawnStructure([game(doubled)])
  assert.equal(doubledProfile.gamesWithDoubledPawns, 1)
  assert.equal(doubledProfile.averageDoubledFiles, 1)

  // Black's passed-pawn direction is reversed.
  const blackPassed = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 0 1'
  const blackProfile = summarizePawnStructure([game(blackPassed, 'black')])
  assert.equal(blackProfile.gamesWithPassedPawns, 0)

  assert.equal(summarizePawnStructure([]).sampledPositions, 0)
  console.log('Pawn structure profile assertions passed')
} finally {
  await server.close()
}
