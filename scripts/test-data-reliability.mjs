import assert from 'node:assert/strict'
import { createServer } from 'vite'

const values = new Map()
const localStorageMock = {
  getItem(key) {
    return values.has(key) ? values.get(key) : null
  },
  setItem(key, value) {
    values.set(key, String(value))
  },
  removeItem(key) {
    values.delete(key)
  },
}
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: localStorageMock })
Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: undefined })
if (!('navigator' in globalThis)) {
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { language: 'fr-FR' } })
}

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})

const validGame = (id) => ({
  id,
  opponent: 'alpha',
  color: 'white',
  result: 'win',
  date: '2026-01-01',
  url: '',
  timeClass: 'rapid',
  errors: [],
  moves: [{ ply: 0, san: 'e4', beforeCp: 20, afterCp: 25 }],
})

try {
  const storage = await server.ssrLoadModule('/src/data/storage.ts')
  const gamesData = await server.ssrLoadModule('/src/data/games.ts')
  const metrics = await server.ssrLoadModule('/src/analysis/metrics.ts')
  const backup = await server.ssrLoadModule('/src/data/backup.ts')
  const settings = await server.ssrLoadModule('/src/settings.ts')

  const nullCpGame = { ...validGame('bad-null-cp'), moves: [{ ply: 0, san: 'e4', beforeCp: null, afterCp: 0 }] }
  const noErrorsGame = validGame('bad-no-errors')
  delete noErrorsGame.errors
  values.set('tempo.games', JSON.stringify([
    validGame('good'),
    nullCpGame,
    noErrorsGame,
    { id: 'bad-shape' },
    null,
    'junk',
  ]))
  await storage.initStorage()

  const loaded = gamesData.loadGames()
  assert.deepEqual(loaded.map((game) => game.id), ['good'], 'loadGames met en quarantaine les parties invalides au lieu de les charger')

  gamesData.saveGames([validGame('good-2')])
  const persisted = JSON.parse(values.get('tempo.games'))
  assert.deepEqual(persisted.map((game) => game.id), ['good', 'good-2'], 'la prochaine sauvegarde purge les entrées invalides')

  const metricGame = (moves) => ({ ...validGame('metric'), moves })
  const nullMove = { ply: 0, san: 'e4', beforeCp: null, afterCp: 0 }
  const validMove = { ply: 0, san: 'e4', beforeCp: 0, afterCp: -300 }

  assert.equal(metrics.gameAccuracy(metricGame([nullMove])), null, 'un coup sans évaluation valide ne compte pas comme un coup parfait')
  assert.equal(
    metrics.gameAccuracy(metricGame([validMove, nullMove])),
    metrics.gameAccuracy(metricGame([validMove])),
    'les évaluations invalides sont exclues de la précision, pas comptées',
  )
  assert.equal(metrics.computeMetrics([metricGame([nullMove])]).accuracy, null, 'la précision globale reste null sans donnée valide')
  const mixedAccuracy = metrics.computeMetrics([metricGame([validMove, nullMove])]).accuracy
  assert.ok(Number.isFinite(mixedAccuracy), 'la précision globale ne produit jamais NaN')

  const backupBase = {
    format: 'tempo-local-backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    trainingAttempts: [],
    settings: settings.defaultSettings,
  }
  await assert.rejects(
    () => backup.restoreBackup({ ...backupBase, games: [nullCpGame] }),
    /invalide/,
    'la restauration rejette toujours une partie avec une évaluation invalide',
  )
  await backup.restoreBackup({ ...backupBase, games: [validGame('restored')] })
  assert.equal(gamesData.loadGames().some((game) => game.id === 'restored'), true, 'une sauvegarde valide se restaure')

  console.log('data reliability: all assertions passed')
} finally {
  await server.close()
}
