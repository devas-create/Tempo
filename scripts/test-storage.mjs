import assert from 'node:assert/strict'
import { createServer } from 'vite'

const values = new Map()
let failNextWriteFor = null
let failNextRemoveFor = null
const localStorageMock = {
  getItem(key) {
    return values.has(key) ? values.get(key) : null
  },
  setItem(key, value) {
    if (failNextWriteFor === key) {
      failNextWriteFor = null
      throw new Error('Simulated quota error')
    }
    values.set(key, String(value))
  },
  removeItem(key) {
    if (failNextRemoveFor === key) {
      failNextRemoveFor = null
      throw new Error('Simulated remove error')
    }
    values.delete(key)
  },
}
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: localStorageMock,
})
Object.defineProperty(globalThis, 'indexedDB', {
  configurable: true,
  value: undefined,
})
if (!('navigator' in globalThis)) {
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { language: 'fr-FR' },
  })
}

// Pas d'IndexedDB dans cet environnement : on exerce explicitement le repli localStorage.
values.set('tempo.games', JSON.stringify([{ id: 'legacy-game' }]))
values.set('tempo.training-progress', JSON.stringify([{ id: 'legacy-attempt' }]))
values.set('tempo.broken', '{invalid json')

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})

let checks = 0
const equal = (actual, expected, message) => {
  checks += 1
  assert.equal(actual, expected, message)
}
const check = (condition, message) => {
  checks += 1
  assert.ok(condition, message)
}

try {
  const storage = await server.ssrLoadModule('/src/data/storage.ts')
  const gamesData = await server.ssrLoadModule('/src/data/games.ts')
  const unsubscribe = storage.subscribeStorageStatus(() => {})
  await storage.initStorage()

  equal(storage.getStorageStatus().mode, 'localstorage', 'sans IndexedDB, le stockage local doit être activé')
  check(storage.getStorageStatus().error?.includes('capacité'), 'le mode de secours doit signaler sa capacité réduite')
  equal(storage.getItem('tempo.games')[0].id, 'legacy-game', 'les anciennes parties doivent être chargées')
  equal(storage.getItem('tempo.training-progress')[0].id, 'legacy-attempt', 'les anciens résultats doivent être chargés')
  equal(values.get('tempo.games'), JSON.stringify([{ id: 'legacy-game' }]), 'en mode de secours, les données historiques doivent rester dans localStorage')
  equal(storage.getItem('tempo.broken'), undefined, 'un JSON historique illisible ne doit pas être chargé')

  storage.setItem('tempo.games', [{ id: 'new-game' }])
  equal(JSON.parse(values.get('tempo.games'))[0].id, 'new-game', 'setItem doit persister dans localStorage en mode de secours')
  equal(storage.getStorageStatus().mode, 'localstorage', 'une écriture réussie doit conserver le mode de secours')

  const beforeGames = storage.getItem('tempo.games')
  const beforeTraining = storage.getItem('tempo.training-progress')
  failNextWriteFor = 'tempo.training-progress'
  await assert.rejects(
    () => storage.setItemsAndWait({
      'tempo.games': [{ id: 'replacement-game' }],
      'tempo.training-progress': [{ id: 'replacement-attempt' }],
    }),
    /Simulated quota error/,
  )
  checks += 1
  equal(storage.getItem('tempo.games'), beforeGames, 'un échec de sauvegarde groupée ne doit pas modifier le cache')
  equal(storage.getItem('tempo.training-progress'), beforeTraining, 'un échec ne doit pas modifier le cache des résultats')
  equal(JSON.parse(values.get('tempo.games'))[0].id, 'new-game', 'un échec partiel doit restaurer la première clé')
  equal(JSON.parse(values.get('tempo.training-progress'))[0].id, 'legacy-attempt', 'un échec partiel doit préserver la seconde clé')
  check(storage.getStorageStatus().error?.includes('restauration a été annulée'), 'un rollback doit être signalé explicitement')

  await storage.setItemsAndWait({
    'tempo.games': [{ id: 'committed-game' }],
    'tempo.training-progress': [{ id: 'committed-attempt' }],
  })
  equal(storage.getItem('tempo.games')[0].id, 'committed-game', 'une sauvegarde groupée réussie doit mettre à jour le cache')
  equal(JSON.parse(values.get('tempo.training-progress'))[0].id, 'committed-attempt', 'une sauvegarde groupée réussie doit persister toutes les clés')

  await storage.setItemAndWait('tempo.single', { ok: true })
  equal(storage.getItem('tempo.single').ok, true, 'setItemAndWait doit attendre et confirmer une écriture')
  await storage.removeItems(['tempo.games', 'tempo.single'])
  equal(storage.getItem('tempo.games'), undefined, 'removeItems doit supprimer la donnée du cache')
  equal(values.has('tempo.single'), false, 'removeItems doit supprimer la donnée persistée')

  await storage.setItemAndWait('tempo.keep', { id: 'preserved' })
  failNextRemoveFor = 'tempo.keep'
  await assert.rejects(() => storage.removeItems(['tempo.keep']), /Simulated remove error/)
  checks += 1
  equal(storage.getItem('tempo.keep').id, 'preserved', 'un échec de suppression ne doit pas vider le cache')
  equal(JSON.parse(values.get('tempo.keep')).id, 'preserved', 'un échec de suppression doit préserver la donnée persistée')
  check(storage.getStorageStatus().error?.includes('Suppression impossible'), 'un échec de suppression doit être visible')
  await storage.removeItems(['tempo.keep'])
  equal(storage.getItem('tempo.keep'), undefined, 'une suppression confirmée doit vider le cache')
  equal(values.has('tempo.keep'), false, 'une suppression confirmée doit vider localStorage')

  // L'import de parties doit attendre la persistance avant de pouvoir naviguer.
  await gamesData.saveGamesAndWait([
    { id: 'imported-1', opponent: 'alpha', color: 'white', result: 'win', date: '2026-01-01', url: '', timeClass: 'rapid', errors: [] },
  ])
  equal(storage.getItem('tempo.games').at(-1).id, 'imported-1', 'saveGamesAndWait doit mettre à jour le cache après confirmation')
  equal(JSON.parse(values.get('tempo.games')).at(-1).id, 'imported-1', 'saveGamesAndWait doit confirmer la persistance des parties')

  const beforeFailedImport = storage.getItem('tempo.games')
  failNextWriteFor = 'tempo.games'
  await assert.rejects(
    () => gamesData.saveGamesAndWait([
      { id: 'imported-failed', opponent: 'beta', color: 'black', result: 'loss', date: '2026-01-02', url: '', timeClass: 'rapid', errors: [] },
    ]),
    /Simulated quota error/,
  )
  checks += 1
  equal(storage.getItem('tempo.games'), beforeFailedImport, 'un import non persisté ne doit pas modifier le cache des parties')
  check(!JSON.parse(values.get('tempo.games')).some((game) => game.id === 'imported-failed'), 'un import échoué ne doit pas apparaître comme sauvegardé')


  // Les tentatives d'exercices ne sont confirmées qu'après écriture effective.
  const trainingProgress = await server.ssrLoadModule('/src/data/trainingProgress.ts')
  await storage.setItemAndWait(trainingProgress.TRAINING_KEY, [])
  const firstAttempt = {
    exerciseId: 'lichess:durable-1',
    theme: 'fork',
    outcome: 'independent',
    hintUsed: false,
    puzzleRating: 1200,
  }
  const savedAttempt = await trainingProgress.recordTrainingAttempt(firstAttempt)
  equal(savedAttempt.exerciseId, 'lichess:durable-1', 'une tentative sauvegardée doit être renvoyée au demandeur')
  equal(trainingProgress.loadTrainingAttempts().length, 1, 'une tentative confirmée doit apparaître dans la progression')
  equal(JSON.parse(values.get(trainingProgress.TRAINING_KEY)).length, 1, 'une tentative confirmée doit être persistée dans localStorage')

  failNextWriteFor = trainingProgress.TRAINING_KEY
  await assert.rejects(
    () => trainingProgress.recordTrainingAttempt({ ...firstAttempt, exerciseId: 'lichess:failed' }),
    /Simulated quota error/,
  )
  checks += 1
  equal(trainingProgress.loadTrainingAttempts().length, 1, 'une sauvegarde échouée ne doit pas polluer le cache')
  equal(JSON.parse(values.get(trainingProgress.TRAINING_KEY)).length, 1, 'une sauvegarde échouée doit préserver les tentatives existantes')

  const concurrent = await Promise.all([
    trainingProgress.recordTrainingAttempt({ ...firstAttempt, exerciseId: 'lichess:concurrent-a' }),
    trainingProgress.recordTrainingAttempt({ ...firstAttempt, exerciseId: 'lichess:concurrent-b' }),
  ])
  equal(concurrent.length, 2, 'les deux écritures concurrentes doivent être confirmées')
  equal(trainingProgress.loadTrainingAttempts().length, 3, 'les écritures concurrentes ne doivent perdre aucune tentative')
  equal(JSON.parse(values.get(trainingProgress.TRAINING_KEY)).length, 3, 'les trois tentatives doivent être durablement persistées')

  unsubscribe()
  console.log(`Local storage regression checks: ${checks} assertions passed`)
} finally {
  await server.close()
}
