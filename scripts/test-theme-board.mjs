import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', optimizeDeps: { noDiscovery: true } })

try {
  const { situationsOf, buildThemeBoard, biggestLeak, aggregateFamilyDiagnostics } = await server.ssrLoadModule('/src/analysis/themeBoard.ts')
  const move = (fen, bestUci, afterCp = 0, ply = 0) => ({ ply, san: 'x', fen, bestUci, beforeCp: 0, afterCp })

  const rook = '4k3/P7/8/8/8/8/7r/4K2R w - - 0 1'
  assert.deepEqual(situationsOf(move(rook, 'h1h2'), 'white'), ['rookEnd', 'myPasser', 'even', 'capture'])
  assert.deepEqual(situationsOf(move('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', 'e2e4'), 'white'), ['pawnEnd', 'even', 'quiet'])
  assert.ok(situationsOf(move('4k3/8/8/8/8/8/4r3/4K3 w - - 0 1', 'e1e2'), 'white').includes('inCheck'))
  assert.deepEqual(situationsOf({ ply: 0, san: 'x', beforeCp: 0, afterCp: 0 }, 'white'), [])

  const pawn = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1'
  const middle = 'r1bqkbnr/pppppppp/2n5/8/8/2N5/PPPPPPPP/R1BQKBNR w KQkq - 0 1'
  const side = (color, pawnErrors, middleErrors) => {
    const bad = color === 'white' ? -900 : 900
    return [
      ...Array.from({ length: 10 }, (_, i) => ({ ...move(pawn, 'e2e4', i < pawnErrors ? bad : 0, i), color })),
      ...Array.from({ length: 30 }, (_, i) => ({ ...move(middle, 'c3e4', i < middleErrors ? bad : 0, 10 + i), color })),
    ]
  }
  const make = (own, opposite) => Array.from({ length: 6 }, (_, g) => ({
    id: String(g), color: 'white', result: 'loss', date: `2026-01-0${g + 1}`, opponent: 'x', errors: [], moves: [],
    allMoves: [...side('white', ...own), ...side('black', ...opposite)],
  }))

  // Des erreurs en finale de pions que les adversaires ne font pas : c'est personnel.
  const board = buildThemeBoard(make([5, 1], [1, 5]))
  assert.equal(board.games, 6)
  assert.equal(board.moves, 240)
  const leak = biggestLeak(board)
  assert.equal(leak.key, 'pawnEnd')
  assert.equal(leak.verdict, 'weak')
  assert.equal(leak.examples.length, 5)
  assert.equal(new Set(leak.examples.map((e) => e.gameId)).size, 5)

  // Les mêmes erreurs chez les adversaires : la situation est difficile, pas le joueur.
  assert.equal(biggestLeak(buildThemeBoard(make([5, 1], [5, 1]))), null)
  // Une seule partie ne suffit pas pour conclure ; sans les coups adverses, rien n'est comparé.
  assert.equal(biggestLeak(buildThemeBoard(make([5, 1], [1, 5]).slice(0, 1))), null)
  assert.equal(buildThemeBoard(make([5, 1], [1, 5]).map(({ allMoves, ...game }) => game)).moves, 0)
  assert.equal(buildThemeBoard([]).moves, 0)
  assert.deepEqual(buildThemeBoard([]).families, [])

  // Plusieurs motifs tactiques sont agrégés dans une seule famille ; un coup peut
  // compter dans plusieurs motifs, mais les parties sont comptées une seule fois.
  const families = aggregateFamilyDiagnostics([
    { themeId: 'fork', found: 2, missed: 1, opportunities: 3, gamesObserved: 2, gamesWithMisses: 1, gamesWithOpportunities: 2, missedRate: 1 / 3, evidence: 'insufficient' },
    { themeId: 'pin', found: 1, missed: 2, opportunities: 3, gamesObserved: 2, gamesWithMisses: 1, gamesWithOpportunities: 2, missedRate: 2 / 3, evidence: 'insufficient' },
    { themeId: 'promotion', found: 1, missed: 0, opportunities: 1, gamesObserved: 1, gamesWithMisses: 0, gamesWithOpportunities: 1, missedRate: 0, evidence: 'insufficient' },
    { themeId: 'hanging-piece', found: 0, missed: 0, opportunities: 0, gamesObserved: 0, gamesWithMisses: 0, gamesWithOpportunities: 0, missedRate: null, evidence: 'insufficient' },
  ], [
    { gameId: 'a', date: '', found: { fork: 1 }, missed: { pin: 1 } },
    { gameId: 'b', date: '', found: { fork: 1 }, missed: {} },
    { gameId: 'c', date: '', found: { promotion: 1 }, missed: {} },
  ])
  const tactics = families.find((family) => family.id === 'tactics')
  assert.equal(tactics.found, 3)
  assert.equal(tactics.missed, 3)
  assert.equal(tactics.opportunities, 6)
  assert.equal(tactics.gamesWithOpportunities, 2)
  assert.equal(tactics.themes.length, 2)
  const conversion = families.find((family) => family.id === 'conversion')
  assert.equal(conversion.opportunities, 1)
  assert.equal(families.some((family) => family.id === 'defense'), false)

  console.log('Theme board: all assertions passed')
} finally {
  await server.close()
}
