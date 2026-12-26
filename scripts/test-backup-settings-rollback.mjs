import assert from 'node:assert/strict'
import { createServer } from 'vite'

const values = new Map()
let failSettingsWrite = false
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key) => values.has(key) ? values.get(key) : null,
    setItem(key, value) {
      if (key === 'tempo.settings' && failSettingsWrite) {
        failSettingsWrite = false
        throw new Error('Simulated settings quota error')
      }
      values.set(key, String(value))
    },
    removeItem: (key) => values.delete(key),
  },
})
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

try {
  const storage = await server.ssrLoadModule('/src/data/storage.ts')
  await storage.initStorage()
  const games = await server.ssrLoadModule('/src/data/games.ts')
  const training = await server.ssrLoadModule('/src/data/trainingProgress.ts')
  const settings = await server.ssrLoadModule('/src/settings.ts')
  const backup = await server.ssrLoadModule('/src/data/backup.ts')

  const oldGame = { id: 'old', opponent: 'old', color: 'white', result: 'win', date: '2026-01-01', url: '', timeClass: 'rapid', errors: [], moves: [] }
  const oldAttempt = { id: 'old-attempt', exerciseId: 'old', theme: 'fork', outcome: 'independent', hintUsed: false, completedAt: 1 }
  const oldSettings = { lang: 'fr', theme: 'light', tone: 'kind', target: 1400, pseudo: 'ancien', board: 'tempo' }
  storage.setItem(games.GAMES_KEY, [oldGame])
  storage.setItem(training.TRAINING_KEY, [oldAttempt])
  settings.saveSettings(oldSettings)

  const replacement = {
    format: 'tempo-local-backup',
    version: 1,
    exportedAt: '2026-12-21T00:00:00.000Z',
    games: [{ ...oldGame, id: 'new', opponent: 'new' }],
    trainingAttempts: [{ ...oldAttempt, id: 'new-attempt', exerciseId: 'new' }],
    settings: { ...oldSettings, pseudo: 'nouveau', theme: 'dark' },
  }

  failSettingsWrite = true
  await assert.rejects(() => backup.restoreBackup(replacement), /anciennes données ont été conservées/)
  assert.equal(games.loadGames()[0].id, 'old', 'settings write failure must roll back games')
  assert.equal(training.loadTrainingAttempts()[0].id, 'old-attempt', 'settings write failure must roll back training')
  assert.equal(settings.loadSettings().pseudo, 'ancien', 'settings write failure must preserve previous settings')
  console.log('Backup settings rollback regression checks: 3 assertions passed')
} finally {
  await server.close()
}
