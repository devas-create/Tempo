import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})

// Position où c1a3 (Ba3) attaque la cavalure f8 : la dame noire d8 défend alors
// deux cibles attaquées (cavalure b8 attaquée par la tour b1, cavalure f8 par le fou a3).
const BASE = '1n1q1nk1/5ppp/8/8/8/8/5PPP/1RB3K1 w - - 0 1'
// Position après c1a3 : la dame est déjà surchargée.
const ALREADY_OVERLOADED = '1n1q1nk1/5ppp/8/8/8/B7/5PPP/1R4K1 w - - 0 1'
// Miroir des couleurs : c8a6 surcharge la dame blanche en d1.
const MIRROR_BASE = '1rb3k1/5ppp/8/8/8/8/5PPP/1N1Q1NK1 b - - 0 1'

try {
  const { detectOverloadedAfterMove } = await server.ssrLoadModule('/src/analysis/tacticalOverload.ts')
  const { detectSkillDiagnostics, DIAGNOSTIC_THEME_IDS } = await server.ssrLoadModule('/src/analysis/skillDiagnostics.ts')
  const { getSkillTheme } = await server.ssrLoadModule('/src/analysis/skillTaxonomy.ts')

  const overloaded = detectOverloadedAfterMove(BASE, 'c1a3')
  assert.ok(overloaded, 'c1a3 doit surcharger la dame noire en d8')
  assert.equal(overloaded.square, 'd8')
  assert.equal(overloaded.type, 'q')
  assert.equal(overloaded.side, 'black')
  assert.equal(overloaded.targets.length, 2)
  assert.deepEqual(overloaded.targets.map((target) => target.square).sort(), ['b8', 'f8'])

  assert.equal(detectOverloadedAfterMove(BASE, 'h2h3'), null, 'un coup quiet ne doit pas créer de surcharge')
  assert.equal(detectOverloadedAfterMove(ALREADY_OVERLOADED, 'h2h3'), null, 'une surcharge déjà présente ne doit pas être redétectée')
  assert.equal(detectOverloadedAfterMove(BASE, 'a1a8'), null, 'coup illégal → null')
  assert.equal(detectOverloadedAfterMove(BASE, undefined), null)

  const mirror = detectOverloadedAfterMove(MIRROR_BASE, 'c8a6')
  assert.ok(mirror, 'miroir : c8a6 doit surcharger la dame blanche en d1')
  assert.equal(mirror.square, 'd1')
  assert.equal(mirror.side, 'white')

  // Intégration : le theme est enregistré et compté dans les diagnostics.
  assert.ok(DIAGNOSTIC_THEME_IDS.includes('overload'))
  const game = (fen, uci, bestPv) => ({
    id: `g-${uci}`, opponent: 'test', color: 'white',
    result: 'win', date: '2026-01-01', url: '', timeClass: 'rapid', errors: [],
    moves: [{ ply: 0, san: 'move', beforeCp: 0, afterCp: 0, fen, bestUci: uci, bestPv, playedUci: uci }],
  })
  const diagnostics = detectSkillDiagnostics([game(BASE, 'c1a3', ['c1a3', 'h7h6', 'a3f8', 'h6h5']), game(ALREADY_OVERLOADED, 'h2h3')])
  const theme = diagnostics.find((item) => item.themeId === 'overload')
  assert.ok(theme, 'le theme overload doit apparaître dans les diagnostics')
  assert.equal(theme.found, 1, 'seul le coup qui crée la surcharge doit compter comme trouvé')
  assert.equal(theme.missed, 0)

  // Taxonomie : le nouveau theme est référencé en partial.
  assert.equal(getSkillTheme('overload')?.availability, 'partial')
  assert.equal(getSkillTheme('overload')?.family, 'tactics')

  console.log('tactical overload: all assertions passed')
} finally {
  await server.close()
}
