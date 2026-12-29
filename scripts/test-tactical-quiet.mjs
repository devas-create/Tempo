import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})

// Position où c1g5 (Bg5, coup silencieux) attaque la dame noire en d8,
// qui n'est défendue par personne : menace concrète créée.
const BASE = '3q2k1/5ppp/8/8/8/8/5PPP/2B3K1 w - - 0 1'
// Position après c1g5 : la dame est déjà en prise.
const ALREADY_HANGING = '3q2k1/5ppp/8/8/6B1/8/5PPP/6K1 w - - 0 1'
// Miroir des couleurs : c8g4 crée la même menace pour la dame blanche en d1.
const MIRROR_BASE = '2b3k1/5ppp/8/8/8/8/5PPP/3Q2K1 b - - 0 1'
// Capture avec échec : exclu du coup silencieux.
const CAPTURE_CHECK = 'r5k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1'
// e1a1 (Qa1, coup silencieux) n'attaque rien mais crée la menace Qa8 mat
// (le roi g8 est bloqué par ses propres pions). Avant le coup, pas de mat en 1.
const MATE_THREAT = '6k1/5ppp/8/8/8/8/5PPP/4Q1K1 w - - 0 1'
// g6g7 (coup silencieux, sans échec : le roi noir est en h7) rend la promotion
// g8=Q possible : elle ne l'était pas avant.
const PROMO_THREAT = '8/7k/6P1/8/8/8/8/7K w - - 0 1'

try {
  const { detectQuietMoveAfterMove } = await server.ssrLoadModule('/src/analysis/tacticalQuiet.ts')
  const { detectSkillDiagnostics, DIAGNOSTIC_THEME_IDS } = await server.ssrLoadModule('/src/analysis/skillDiagnostics.ts')
  const { getSkillTheme } = await server.ssrLoadModule('/src/analysis/skillTaxonomy.ts')

  const quiet = detectQuietMoveAfterMove(BASE, 'c1g5')
  assert.ok(quiet, 'c1g5 est un coup silencieux qui crée une menace')
  assert.equal(quiet.moveUci, 'c1g5')
  assert.equal(quiet.reason, 'hanging-threat')

  assert.equal(detectQuietMoveAfterMove(BASE, 'h2h3'), null, 'un coup quiet sans menace ne compte pas')
  assert.equal(detectQuietMoveAfterMove(ALREADY_HANGING, 'h2h3'), null, 'une pièce déjà en prise ne doit pas être redétectée')
  assert.equal(detectQuietMoveAfterMove(CAPTURE_CHECK, 'a1a8'), null, 'capture avec échec exclue du coup silencieux')
  const mateThreat = detectQuietMoveAfterMove(MATE_THREAT, 'e1a1')
  assert.ok(mateThreat, 'e1a1 crée la menace Qa8 mat')
  assert.equal(mateThreat.reason, 'mate-threat')
  const promoThreat = detectQuietMoveAfterMove(PROMO_THREAT, 'g6g7')
  assert.ok(promoThreat, 'g6g7 rend la promotion possible')
  assert.equal(promoThreat.reason, 'promotion-threat')
  assert.equal(detectQuietMoveAfterMove(BASE, 'a1a8'), null, 'coup illégal → null')
  assert.equal(detectQuietMoveAfterMove(BASE, undefined), null)

  const mirror = detectQuietMoveAfterMove(MIRROR_BASE, 'c8g4')
  assert.ok(mirror, 'miroir : c8g4 est un coup silencieux avec menace')
  assert.equal(mirror.moveUci, 'c8g4')

  // Intégration : le theme est enregistré et compté dans les diagnostics.
  assert.ok(DIAGNOSTIC_THEME_IDS.includes('quiet-move'))
  const game = (fen, uci, bestPv) => ({
    id: `g-${uci}`, opponent: 'test', color: 'white',
    result: 'win', date: '2026-01-01', url: '', timeClass: 'rapid', errors: [],
    moves: [{ ply: 0, san: 'move', beforeCp: 0, afterCp: 0, fen, bestUci: uci, bestPv, playedUci: uci }],
  })
  const diagnostics = detectSkillDiagnostics([game(BASE, 'c1g5', ['c1g5', 'h7h6', 'g5d8']), game(ALREADY_HANGING, 'h2h3')])
  const theme = diagnostics.find((item) => item.themeId === 'quiet-move')
  assert.ok(theme, 'le theme quiet-move doit apparaître dans les diagnostics')
  assert.equal(theme.found, 1, 'seul le coup silencieux avec menace compte comme trouvé')
  assert.equal(theme.missed, 0)

  // Taxonomie : quiet-move passe de planned à partial.
  assert.equal(getSkillTheme('quiet-move')?.availability, 'partial')

  console.log('tactical quiet: all assertions passed')
} finally {
  await server.close()
}
