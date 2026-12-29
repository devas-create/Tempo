import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})

const BASE = '4k1r1/8/8/6q1/7P/8/3PP3/3BKBNR b - - 0 1'
const MIRROR_BASE = 'rnbkb3/3pp3/8/p7/1Q6/8/8/1R1K4 w - - 0 1'
const ESCAPE = '4k1r1/8/8/6q1/7P/8/4P3/3BKBNR b - - 0 1'
const CHECKMATE = '4k1r1/8/8/6q1/7P/8/3PP3/3BKBN1 b - - 0 1'
// Forme géométrique : Qf6+ échec (f6-e5-d4), attaque la tour d6 (défenseur
// nouvellement attaqué), seul défenseur du fou d8 que la dame attaque aussi
// (f6-e7-d8).
const GEOMETRIC = '3b4/8/3r4/8/3k4/8/5Q2/6K1 w - - 0 1'

try {
  const { detectDeflectionAfterMove } = await server.ssrLoadModule('/src/analysis/tacticalDeflection.ts')
  const { detectSkillDiagnostics, DIAGNOSTIC_THEME_IDS, themesCreatedBy } = await server.ssrLoadModule('/src/analysis/skillDiagnostics.ts')
  const { getSkillTheme } = await server.ssrLoadModule('/src/analysis/skillTaxonomy.ts')
  const { LICHESS_ANGLE, themeForAngle } = await server.ssrLoadModule('/src/analysis/puzzleSelection.ts')

  const deflection = detectDeflectionAfterMove(BASE, 'g5h4')
  assert.ok(deflection, 'Qxh4+ doit dévier la tour h1 de la défense du cavalier g1')
  assert.equal(deflection.moveUci, 'g5h4')
  assert.equal(deflection.defenderSquare, 'h1')
  assert.equal(deflection.defenderType, 'r')
  assert.equal(deflection.targetSquare, 'g1')
  assert.equal(deflection.side, 'white')

  const mirror = detectDeflectionAfterMove(MIRROR_BASE, 'b4a5')
  assert.ok(mirror, 'le miroir doit dévier la tour a8 de la défense du cavalier b8')
  assert.equal(mirror.defenderSquare, 'a8')
  assert.equal(mirror.targetSquare, 'b8')
  assert.equal(mirror.side, 'black')

  assert.equal(detectDeflectionAfterMove(BASE, 'g5g6'), null, 'un coup sans échec ne compte pas')
  // Sémantique élargie (candidat géométrique) : Qxh4+ dévie la tour h1, seul
  // défenseur du cavalier g1 attaqué par la tour g8 — même sans déviation forcée.
  const escape = detectDeflectionAfterMove(ESCAPE, 'g5h4')
  assert.ok(escape, 'Qxh4+ dévie géométriquement la tour h1 du cavalier g1')
  assert.equal(escape.defenderSquare, 'h1')
  assert.equal(escape.targetSquare, 'g1')
  assert.equal(detectDeflectionAfterMove(CHECKMATE, 'g5h4'), null, 'un mat ne compte pas comme une déviation')
  assert.equal(detectDeflectionAfterMove(BASE, 'a1a8'), null, 'coup illégal → null')
  assert.equal(detectDeflectionAfterMove(BASE, undefined), null)

  const geometric = detectDeflectionAfterMove(GEOMETRIC, 'f2f6')
  assert.ok(geometric, 'Qf6+ dévie géométriquement la tour d6 du fou d8')
  assert.equal(geometric.defenderSquare, 'd6')
  assert.equal(geometric.defenderType, 'r')
  assert.equal(geometric.targetSquare, 'd8')

  assert.ok(themesCreatedBy(BASE, 'g5h4').has('deflection'))
  assert.ok(DIAGNOSTIC_THEME_IDS.includes('deflection'))
  assert.equal(getSkillTheme('deflection')?.availability, 'partial')
  assert.equal(LICHESS_ANGLE.deflection, 'deflection')
  assert.equal(themeForAngle('deflection'), 'deflection')

  const game = (fen, uci) => ({
    id: `g-${fen.slice(0, 8)}-${uci}`, opponent: 'test', color: 'black',
    result: 'win', date: '2026-01-01', url: '', timeClass: 'rapid', errors: [],
    moves: [{ ply: 0, san: 'move', beforeCp: 0, afterCp: 0, fen, bestUci: uci, playedUci: uci }],
  })
  const diagnostics = detectSkillDiagnostics([game(BASE, 'g5h4'), game(ESCAPE, 'g5h4')])
  const theme = diagnostics.find((item) => item.themeId === 'deflection')
  assert.ok(theme, 'le thème deflection doit apparaître dans les diagnostics')
  assert.equal(theme.found, 0, 'une déviation géométrique qui ne rapporte rien (ici elle perd la dame) n’est pas comptée')
  assert.equal(theme.missed, 0)

  console.log('tactical deflection: all assertions passed')
} finally {
  await server.close()
}
