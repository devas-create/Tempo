import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})

// Position où le coup c1f4 (Bf4) complète le piège de la cavalure noire en a8 :
// attaquée par le pion b7 (moins cher), fuites b6 (tour b1) et c7 (fou f4) couvertes.
const BASE = 'n5k1/1P3ppp/8/8/8/8/5PPP/1RB3K1 w - - 0 1'
// Position après c1f4 : la cavalure est déjà piégée.
const ALREADY_TRAPPED = 'n5k1/1P3ppp/8/8/5B2/8/5PPP/1R4K1 w - - 0 1'
// Miroir des couleurs : la cavalure blanche en a1 est piégée par c8f5.
const MIRROR_BASE = '1rb3k1/5ppp/8/8/8/8/1p3PPP/N5K1 b - - 0 1'

try {
  const { detectTrappedPieceAfterMove } = await server.ssrLoadModule('/src/analysis/tacticalTrapped.ts')
  const { detectSkillDiagnostics, DIAGNOSTIC_THEME_IDS } = await server.ssrLoadModule('/src/analysis/skillDiagnostics.ts')
  const { getSkillTheme } = await server.ssrLoadModule('/src/analysis/skillTaxonomy.ts')

  const trapped = detectTrappedPieceAfterMove(BASE, 'c1f4')
  assert.ok(trapped, 'c1f4 doit piéger la cavalure noire en a8')
  assert.equal(trapped.square, 'a8')
  assert.equal(trapped.type, 'n')
  assert.equal(trapped.side, 'black')
  assert.equal(trapped.moveUci, 'c1f4')

  assert.equal(detectTrappedPieceAfterMove(BASE, 'h2h3'), null, 'un coup quiet ne doit pas créer de piège')
  assert.equal(detectTrappedPieceAfterMove(ALREADY_TRAPPED, 'h2h3'), null, 'un piège déjà présent ne doit pas être redétecté')
  assert.equal(detectTrappedPieceAfterMove(BASE, 'a1a8'), null, 'coup illégal → null')
  assert.equal(detectTrappedPieceAfterMove(BASE, undefined), null)
  assert.equal(detectTrappedPieceAfterMove(BASE, 'bad'), null)

  const mirror = detectTrappedPieceAfterMove(MIRROR_BASE, 'c8f5')
  assert.ok(mirror, 'miroir : c8f5 doit piéger la cavalure blanche en a1')
  assert.equal(mirror.square, 'a1')
  assert.equal(mirror.side, 'white')

  // Intégration : le theme est enregistré et compté dans les diagnostics.
  assert.ok(DIAGNOSTIC_THEME_IDS.includes('trapped-piece'))
  const game = (fen, uci, bestPv) => ({
    id: `g-${uci}`, opponent: 'test', color: 'white',
    result: 'win', date: '2026-01-01', url: '', timeClass: 'rapid', errors: [],
    moves: [{ ply: 0, san: 'move', beforeCp: 0, afterCp: 0, fen, bestUci: uci, bestPv, playedUci: uci }],
  })
  const diagnostics = detectSkillDiagnostics([game(BASE, 'c1f4', ['c1f4', 'f7f6', 'b7a8q', 'g8f7']), game(ALREADY_TRAPPED, 'h2h3')])
  const theme = diagnostics.find((item) => item.themeId === 'trapped-piece')
  assert.ok(theme, 'le theme trapped-piece doit apparaître dans les diagnostics')
  assert.equal(theme.found, 1, 'seul le coup qui crée le piège doit compter comme trouvé')
  assert.equal(theme.missed, 0)

  // Taxonomie : le theme passe de planned à partial.
  assert.equal(getSkillTheme('trapped-piece')?.availability, 'partial')

  console.log('tactical trapped: all assertions passed')
} finally {
  await server.close()
}
