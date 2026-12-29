import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})

const BASE = 'n5k1/1P3ppp/8/8/8/8/5PPP/1RB3K1 w - - 0 1'
const ALREADY_TRAPPED = 'n5k1/1P3ppp/8/8/5B2/8/5PPP/1R4K1 w - - 0 1'
const OVERLOAD_BASE = '1n1q1nk1/5ppp/8/8/8/8/5PPP/1RB3K1 w - - 0 1'
const ALREADY_OVERLOADED = '1n1q1nk1/5ppp/8/8/8/B7/5PPP/1R4K1 w - - 0 1'

try {
  const { evaluateTacticalDetectors, summarizeCounts } = await server.ssrLoadModule('/src/analysis/tacticalDetectorEval.ts')
  const { evaluatePrecision } = await server.ssrLoadModule('/src/analysis/detectorEval.ts')

  // Calcul des métriques à partir de compteurs arbitraires (validation du calcul).
  const mixed = summarizeCounts('fork', { tp: 2, fp: 1, fn: 1, tn: 4, coverage: 8 })
  assert.equal(mixed.precision, 2 / 3)
  assert.equal(mixed.recall, 2 / 3)
  assert.equal(mixed.f1, 2 / 3)
  assert.equal(mixed.coverage, 8)

  const none = summarizeCounts('fork', { tp: 0, fp: 0, fn: 0, tn: 5, coverage: 5 })
  assert.equal(none.precision, null)
  assert.equal(none.recall, null)
  assert.equal(none.f1, null)

  const noExpected = summarizeCounts('fork', { tp: 0, fp: 2, fn: 0, tn: 3, coverage: 5 })
  assert.equal(noExpected.precision, 0)
  assert.equal(noExpected.recall, null)
  assert.equal(noExpected.f1, null)

  const perfect = summarizeCounts('fork', { tp: 1, fp: 0, fn: 0, tn: 0, coverage: 1 })
  assert.equal(perfect.precision, 1)
  assert.equal(perfect.recall, 1)
  assert.equal(perfect.f1, 1)

  // Évaluation sur fixtures synthétiques connues (étiquettes honnêtes).
  const fixtures = [
    { id: 'F1', fen: BASE, uci: 'c1f4', expected: ['trapped-piece'] },
    { id: 'F2', fen: BASE, uci: 'h2h3', expected: [] },
    { id: 'F3', fen: ALREADY_TRAPPED, uci: 'h2h3', expected: [] },
    { id: 'F4', fen: OVERLOAD_BASE, uci: 'c1a3', expected: ['overload'] },
    { id: 'F5', fen: OVERLOAD_BASE, uci: 'h2h3', expected: [] },
    { id: 'F6', fen: ALREADY_OVERLOADED, uci: 'h2h3', expected: [] },
  ]
  const metrics = evaluateTacticalDetectors(fixtures, ['trapped-piece', 'overload'])
  assert.equal(metrics.length, 2)

  const trapped = metrics.find((item) => item.theme === 'trapped-piece')
  assert.equal(trapped.tp, 1)
  assert.equal(trapped.fp, 0)
  assert.equal(trapped.fn, 0)
  assert.equal(trapped.tn, 5)
  assert.equal(trapped.coverage, 6)
  assert.equal(trapped.precision, 1)
  assert.equal(trapped.recall, 1)
  assert.equal(trapped.f1, 1)

  const overload = metrics.find((item) => item.theme === 'overload')
  assert.equal(overload.tp, 1)
  assert.equal(overload.fp, 0)
  assert.equal(overload.fn, 0)
  assert.equal(overload.tn, 5)
  assert.equal(overload.precision, 1)
  assert.equal(overload.recall, 1)
  assert.equal(overload.f1, 1)

  // Fixtures synthétiques du theme quiet-move.
  const QUIET_BASE = '3q2k1/5ppp/8/8/8/8/5PPP/2B3K1 w - - 0 1'
  const ALREADY_HANGING = '3q2k1/5ppp/8/8/6B1/8/5PPP/6K1 w - - 0 1'
  const quietFixtures = [
    { id: 'Q1', fen: QUIET_BASE, uci: 'c1g5', expected: ['quiet-move'] },
    { id: 'Q2', fen: QUIET_BASE, uci: 'h2h3', expected: [] },
    { id: 'Q3', fen: ALREADY_HANGING, uci: 'h2h3', expected: [] },
  ]
  const quietMetrics = evaluateTacticalDetectors(quietFixtures, ['quiet-move'])
  const quiet = quietMetrics.find((item) => item.theme === 'quiet-move')
  assert.equal(quiet.tp, 1)
  assert.equal(quiet.fp, 0)
  assert.equal(quiet.fn, 0)
  assert.equal(quiet.tn, 2)
  assert.equal(quiet.coverage, 3)
  assert.equal(quiet.precision, 1)
  assert.equal(quiet.recall, 1)
  assert.equal(quiet.f1, 1)

  // Fixtures synthétiques du theme attraction : la forme « offre punissable »
  // (b7a6) a été supprimée après mesure labo ; la forme de référence est
  // désormais l'attraction du roi par échec (Qxf1+ Rxf1, puis Re1).
  const KING_LURE = '4r1k1/5pp1/q6p/8/8/2R5/2Qp1PPP/5RK1 b - - 0 33'
  const SAFE_CAPTURE = 'r5k1/1B3ppp/8/8/8/8/5PPP/6K1 w - - 0 1'
  const attractionFixtures = [
    { id: 'A1', fen: KING_LURE, uci: 'a6f1', expected: ['attraction'] },
    { id: 'A2', fen: 'r5k1/1B3ppp/8/1P6/8/8/5PPP/6K1 w - - 0 1', uci: 'b7a6', expected: [] },
    { id: 'A3', fen: SAFE_CAPTURE, uci: 'b7a6', expected: [] },
  ]
  const attractionMetrics = evaluateTacticalDetectors(attractionFixtures, ['attraction'])
  const attraction = attractionMetrics.find((item) => item.theme === 'attraction')
  assert.equal(attraction.tp, 1)
  assert.equal(attraction.fp, 0)
  assert.equal(attraction.fn, 0)
  assert.equal(attraction.tn, 2)
  assert.equal(attraction.coverage, 3)
  assert.equal(attraction.precision, 1)
  assert.equal(attraction.recall, 1)
  assert.equal(attraction.f1, 1)

  const DEFLECTION_BASE = '4k1r1/8/8/6q1/7P/8/3PP3/3BKBNR b - - 0 1'
  const DEFLECTION_MIRROR = 'rnbkb3/3pp3/8/p7/1Q6/8/8/1R1K4 w - - 0 1'
  const DEFLECTION_ESCAPE = '4k1r1/8/8/6q1/7P/8/4P3/3BKBNR b - - 0 1'
  const DEFLECTION_CHECKMATE = '4k1r1/8/8/6q1/7P/8/3PP3/3BKBN1 b - - 0 1'
  const deflectionFixtures = [
    { id: 'D1', fen: DEFLECTION_BASE, uci: 'g5h4', expected: ['deflection'] },
    { id: 'D2', fen: DEFLECTION_MIRROR, uci: 'b4a5', expected: ['deflection'] },
    { id: 'D3', fen: DEFLECTION_BASE, uci: 'g5g6', expected: [] },
    { id: 'D4', fen: DEFLECTION_ESCAPE, uci: 'g5h4', expected: ['deflection'] },
    { id: 'D5', fen: DEFLECTION_CHECKMATE, uci: 'g5h4', expected: [] },
  ]
  const deflectionMetrics = evaluateTacticalDetectors(deflectionFixtures, ['deflection'])
  const deflection = deflectionMetrics.find((item) => item.theme === 'deflection')
  assert.equal(deflection.tp, 3)
  assert.equal(deflection.fp, 0)
  assert.equal(deflection.fn, 0)
  assert.equal(deflection.tn, 2)
  assert.equal(deflection.coverage, 5)
  assert.equal(deflection.precision, 1)
  assert.equal(deflection.recall, 1)
  assert.equal(deflection.f1, 1)

  console.log('tactical detector eval: all assertions passed')

  // Précision : les puzzles étiquetés avec un thème sont exclus de ses négatifs,
  // les autres comptent comme négatifs avec détection éventuelle (faux positif).
  const FORK_FEN = '3r3k/8/8/4N3/8/8/8/4K3 w - - 0 1'
  const FORK_SOLUTION = ['e5f7', 'h8g8', 'f7d8']
  const QUIET_FEN = '7k/8/P7/8/8/8/8/4K3 w - - 0 1'
  const QUIET_SOLUTION = ['e1e2', 'h8g7', 'e2e3']
  const precision = evaluatePrecision([
    { fen: FORK_FEN, solution: FORK_SOLUTION, lichessThemes: ['fork'] },
    { fen: QUIET_FEN, solution: QUIET_SOLUTION, lichessThemes: [] },
    { fen: QUIET_FEN, solution: QUIET_SOLUTION, lichessThemes: ['promotion'] },
    { fen: QUIET_FEN, solution: QUIET_SOLUTION, lichessThemes: ['promotion'] },
    { fen: 'illégale', solution: ['e1e2'], lichessThemes: [] },
  ])
  assert.equal(precision.fork.negatives, 3, 'le puzzle fourchette est exclu des négatifs de fork, l’illégale est ignorée')
  assert.equal(precision.fork.falsePositives, 0, 'aucune fourchette dans la position calme')
  assert.equal(precision.promotion.negatives, 2, 'seuls les puzzles étiquetés promotion sont exclus des négatifs de promotion')
  assert.equal(precision.promotion.falsePositives, 0)
  assert.equal(precision['quiet-move'].negatives, 4)
  assert.equal(precision['quiet-move'].falsePositives, 0, 'une marche royale calme ne crée aucune menace')
  console.log('precision eval: all assertions passed')
} finally {
  await server.close()
}
