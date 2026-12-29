import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})

// Position où b7a6 offre le fou en a6 : la tour noire a8 peut capturer,
// et après Rxa6 la tour est attaquée par le pion blanc b5 (moins cher).
const BASE = 'r5k1/1B3ppp/8/1P6/8/8/5PPP/6K1 w - - 0 1'
// Même offre mais sans pion b5 : la capture adverse est sûre, pas d'attraction.
const SAFE_CAPTURE = 'r5k1/1B3ppp/8/8/8/8/5PPP/6K1 w - - 0 1'
// Miroir des couleurs : b2a3 offre le fou en a3, capturable par a1a3.
const MIRROR_BASE = '6k1/5ppp/8/8/1p6/8/1b3PPP/R5K1 b - - 0 1'
// Position réelle (puzzle Lichess EziqY) : Da6f1+ (Qxf1+) attire le roi blanc
// en f1 (Rxf1 forcé), puis Re1 mat. Attraction du roi par échec.
const KING_LURE = '4r1k1/5pp1/q6p/8/8/2R5/2Qp1PPP/5RK1 b - - 0 33'

try {
  const { detectAttractionAfterMove } = await server.ssrLoadModule('/src/analysis/tacticalAttraction.ts')
  const { detectSkillDiagnostics, DIAGNOSTIC_THEME_IDS } = await server.ssrLoadModule('/src/analysis/skillDiagnostics.ts')
  const { getSkillTheme } = await server.ssrLoadModule('/src/analysis/skillTaxonomy.ts')

  // L'ancienne forme « offre punissable » (prise qui laisse le preneur vulnérable)
  // est supprimée : mesurée au labo, 1/50 de rappel puzzle contre 241/1056
  // d'inondations en parties réelles. Une offre avec reprise gagnante mais sans
  // force (pas d'échec, preneur non roi) n'est plus une attraction.
  const attraction = detectAttractionAfterMove(BASE, 'b7a6')
  assert.equal(attraction, null, 'une offre punissable sans force (forme 1 supprimée) n’est plus une attraction')

  assert.equal(detectAttractionAfterMove(BASE, 'h2h3'), null, 'un coup sans offre ne compte pas')
  assert.equal(detectAttractionAfterMove(SAFE_CAPTURE, 'b7a6'), null, 'une capture adverse sûre ne compte pas')
  assert.equal(detectAttractionAfterMove(BASE, 'a1a8'), null, 'coup illégal → null')
  assert.equal(detectAttractionAfterMove(BASE, undefined), null)

  const mirror = detectAttractionAfterMove(MIRROR_BASE, 'b2a3')
  assert.equal(mirror, null, 'miroir : même forme 1 supprimée, pas d’attraction')

  const kingLure = detectAttractionAfterMove(KING_LURE, 'a6f1')
  assert.ok(kingLure, 'Qxf1+ attire le roi en f1 (forme par échec)')
  assert.equal(kingLure.square, 'f1')
  assert.equal(kingLure.punishingCapture, 'g1f1')

  // Troisième forme, par sacrifice suivi : la dame se pose en g5 sans défenseur,
  // hxg5 est sûr immédiatement, mais la combinaison poursuit par Nh3+ (position
  // réelle de puzzle). Un échange normal garde un défenseur : il ne déclenche pas.
  const SAC_FOLLOW_UP = 'r2q1rk1/1p3p1p/p1bp2pQ/4p1N1/5nP1/3B3P/PPP2P2/RN3RK1 b - - 5 18'
  const PLAIN_EXCHANGE = '4r1k1/5p1p/1p6/2n5/8/4Q3/5PPP/6K1 w - - 0 1'
  const sacOffer = detectAttractionAfterMove(SAC_FOLLOW_UP, 'd8g5')
  assert.ok(sacOffer, 'Qxg5 sans défenseur avec échec de suivi est une offre par sacrifice')
  assert.equal(sacOffer.square, 'g5')
  assert.equal(sacOffer.punishingCapture, 'h6g5')
  assert.equal(detectAttractionAfterMove(PLAIN_EXCHANGE, 'e3c5'), null,
    'un échange normal contre une pièce défendue, sans suivi forcé, n’est pas une attraction')

  // Intégration : le theme est enregistré et compté dans les diagnostics.
  assert.ok(DIAGNOSTIC_THEME_IDS.includes('attraction'))
  const game = (fen, uci, bestPv) => ({
    id: `g-${uci}`, opponent: 'test', color: 'white',
    result: 'win', date: '2026-01-01', url: '', timeClass: 'rapid', errors: [],
    moves: [{ ply: 0, san: 'move', beforeCp: 0, afterCp: 0, fen, bestUci: uci, bestPv, playedUci: uci }],
  })
  const diagnostics = detectSkillDiagnostics([game(KING_LURE, 'a6f1', ['a6f1', 'g1f1', 'e8e1']), game(SAFE_CAPTURE, 'b7a6')])
  const theme = diagnostics.find((item) => item.themeId === 'attraction')
  assert.ok(theme, 'le theme attraction doit apparaître dans les diagnostics')
  assert.equal(theme.found, 1, "seule l'attraction du roi par échec compte comme trouvée")
  assert.equal(theme.missed, 0)

  // Taxonomie : attraction passe de planned à partial.
  assert.equal(getSkillTheme('attraction')?.availability, 'partial')

  console.log('tactical attraction: all assertions passed')
} finally {
  await server.close()
}
