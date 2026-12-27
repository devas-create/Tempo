import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})

const DOMAIN_KEYS = ['opening', 'middlegame', 'endgame', 'tactics', 'antiblunder', 'conversion', 'recovery', 'consistency']

function game(id, moves, errors = []) {
  return {
    id, opponent: 'test', color: 'white', result: 'win', date: '2026-01-01',
    url: '', timeClass: 'rapid', errors, moves,
  }
}

const validMove = (ply, beforeCp, afterCp) => ({ ply, san: 'move', beforeCp, afterCp })
const nullCpMove = (ply) => ({ ply, san: 'move', beforeCp: null, afterCp: 0 })

try {
  const { computeMetrics, gameAccuracy } = await server.ssrLoadModule('/src/analysis/metrics.ts')

  const checkInvariants = (metrics, label) => {
    assert.ok(metrics.accuracy === null || (Number.isFinite(metrics.accuracy) && metrics.accuracy >= 0 && metrics.accuracy <= 100), `${label}: accuracy bornée ou null`)
    assert.ok(Number.isFinite(metrics.blundersPerGame) && metrics.blundersPerGame >= 0, `${label}: blundersPerGame fini et positif`)
    assert.equal(metrics.domains.length, DOMAIN_KEYS.length)
    for (const domain of metrics.domains) {
      assert.ok(DOMAIN_KEYS.includes(domain.key), `${label}: domaine connu ${domain.key}`)
      assert.ok(Number.isInteger(domain.sampleSize) && domain.sampleSize >= 0, `${label}: sampleSize entier positif ${domain.key}`)
      assert.ok(
        domain.score === null || (Number.isFinite(domain.score) && domain.score >= 0 && domain.score <= 100),
        `${label}: score de ${domain.key} null ou dans [0,100], reçu ${domain.score}`,
      )
    }
  }

  // Aucun jeu : tout est null, aucun score inventé.
  const empty = computeMetrics([])
  checkInvariants(empty, 'vide')
  assert.equal(empty.accuracy, null)
  for (const domain of empty.domains) assert.equal(domain.score, null, `domaine ${domain.key} null sans données`)

  // Jeux valides : scores bornés.
  const valid = computeMetrics([
    game('g1', [validMove(0, 0, -300), validMove(2, -300, -300)]),
    game('g2', [validMove(0, 400, 400), validMove(2, 400, 0)]),
  ])
  checkInvariants(valid, 'valides')

  // Évaluations invalides (null) : jamais de NaN ni de score inventé.
  const invalid = computeMetrics([game('g3', [nullCpMove(0), nullCpMove(2)])])
  checkInvariants(invalid, 'invalides')
  assert.equal(invalid.accuracy, null, 'précision null sans évaluation valide')
  assert.equal(gameAccuracy(game('g4', [nullCpMove(0)])), null)

  // Mélange valide/invalide : la précision ignore les coups sans évaluation.
  const mixed = computeMetrics([game('g5', [validMove(0, 0, -300), nullCpMove(2)])])
  checkInvariants(mixed, 'mixte')
  assert.ok(Number.isFinite(mixed.accuracy), 'la précision reste calculée sur les coups valides')

  console.log('metrics invariants: all assertions passed')
} finally {
  await server.close()
}
