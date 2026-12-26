import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})

try {
  const { classifyDrop } = await server.ssrLoadModule('/src/chess/parse.ts')
  const { buildMoveReviews } = await server.ssrLoadModule('/src/analysis/moveReview.ts')
  const { winPercent } = await server.ssrLoadModule('/src/analysis/winPercent.ts')
  const { ANALYSIS_PROFILE, DEEP_MIN_DROP_WP, DEEP_MAX_PLIES } =
    await server.ssrLoadModule('/src/analysis/analyze.ts')

  // Contrat des seuils : la catégorie dépend de la baisse de chances de gain, pas des cp bruts.
  assert.equal(classifyDrop(9.999), null)
  assert.equal(classifyDrop(10), 'inaccuracy')
  assert.equal(classifyDrop(19.999), 'inaccuracy')
  assert.equal(classifyDrop(20), 'mistake')
  assert.equal(classifyDrop(29.999), 'mistake')
  assert.equal(classifyDrop(30), 'blunder')
  assert.equal(classifyDrop(100), 'blunder')

  // Position égale : une baisse de 0 à -300 cp représente environ 25 points.
  const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
  const afterE4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1'
  const afterE4E5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 2'

  const whiteEqual = buildMoveReviews(
    ['e4'],
    [start, afterE4],
    [
      { cp: 0, turn: 'w', mate: null },
      { cp: -300, turn: 'b', mate: null },
    ],
  )[0]
  assert.ok(whiteEqual.dropWinPct >= 20 && whiteEqual.dropWinPct < 30)
  assert.equal(whiteEqual.category, 'mistake')

  // Même baisse du point de vue des Noirs : les signes absolus doivent être inversés correctement.
  const blackEqual = buildMoveReviews(
    ['e5'],
    [afterE4, afterE4E5],
    [
      { cp: 0, turn: 'b', mate: null },
      { cp: 300, turn: 'w', mate: null },
    ],
  )[0]
  assert.ok(Math.abs(blackEqual.dropWinPct - whiteEqual.dropWinPct) < 1e-9)
  assert.equal(blackEqual.category, 'mistake')

  // Dans une position déjà gagnante ou perdante, la même perte brute de 300 cp
  // produit une baisse de chances de gain plus faible : c'est le comportement voulu
  // par le modèle actuel, mais pas une preuve de calibration échiquéenne.
  const winningDrop = winPercent(1000) - winPercent(700)
  const losingDrop = winPercent(-1000) - winPercent(-1300)
  assert.ok(winningDrop < 10, 'une position gagnante reste comprimée par la courbe')
  assert.ok(losingDrop < 10, 'une position déjà perdante reste comprimée par la courbe')
  assert.ok(whiteEqual.dropWinPct > winningDrop)
  assert.ok(whiteEqual.dropWinPct > losingDrop)

  // Le profil d'analyse expose explicitement la profondeur et le budget de réanalyse.
  assert.equal(ANALYSIS_PROFILE.baseDepth, 12)
  assert.equal(ANALYSIS_PROFILE.deepDepth, 18)
  assert.equal(ANALYSIS_PROFILE.deepMinDropWinPct, 20)
  assert.equal(ANALYSIS_PROFILE.deepMaxPositions, 6)
  assert.equal(DEEP_MIN_DROP_WP, 20)
  assert.equal(DEEP_MAX_PLIES, 6)

  console.log('Error classification contract: 21 assertions passed')
} finally {
  await server.close()
}
