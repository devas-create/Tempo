import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', optimizeDeps: { noDiscovery: true } })

try {
  const { compareDomains } = await server.ssrLoadModule('/src/analysis/domainComparison.ts')
  const fen = 'r2q1rk1/ppp2ppp/8/8/8/8/PPP2PPP/R2Q1RK1 w - - 0 1' // milieu de jeu
  // Chaque camp joue 6 coups par partie ; `bad` compte les coups qui perdent 200 centipions.
  const game = (i, myBad, theirBad, profile = 'tempo-v5') => ({
    id: `g${i}`, color: 'white', analysisProfile: { id: profile }, errors: [], moves: [],
    allMoves: Array.from({ length: 12 }, (_, ply) => {
      const white = ply % 2 === 0
      const bad = Math.floor(ply / 2) < (white ? myBad : theirBad)
      return { ply: ply + 30, color: white ? 'white' : 'black', fen, beforeCp: 0, afterCp: bad ? (white ? -200 : 200) : 0 }
    }),
  })
  const middlegame = (games) => compareDomains(games).domains.find((d) => d.key === 'middlegame')

  const better = middlegame(Array.from({ length: 30 }, (_, i) => game(i, i % 2, 2 + (i % 2))))
  assert.equal(better.verdict, 'better')
  assert.ok(better.me > better.opponent)
  assert.equal(middlegame(Array.from({ length: 30 }, (_, i) => game(i, 2 + (i % 2), i % 2))).verdict, 'worse')
  assert.equal(middlegame(Array.from({ length: 30 }, (_, i) => game(i, i % 3, (i + 1) % 3))).verdict, 'similar')

  // Trop peu de parties : pas de verdict. Parties vérifiées d'un seul côté : écartées.
  assert.equal(middlegame(Array.from({ length: 9 }, (_, i) => game(i, 0, 3))).verdict, 'unknown')
  assert.equal(compareDomains(Array.from({ length: 30 }, (_, i) => game(i, 0, 3, 'tempo-v4'))).games, 0)
  const endgame = compareDomains([game(0, 0, 0)]).domains.find((d) => d.key === 'endgame')
  assert.equal(endgame.me, null)

  console.log('Domain comparison: all assertions passed')
} finally {
  await server.close()
}
