// Tests du transfert analyse → exercice (sessionStorage, une seule consommation).
// Le module utilise sessionStorage : on fournit une implémentation en mémoire.
const store = new Map()
globalThis.sessionStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => { store.set(key, value) },
  removeItem: (key) => { store.delete(key) },
}

import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  root: new URL('../', import.meta.url).pathname,
  logLevel: 'error',
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})

const { savePendingExercise, takePendingExercise } = await server.ssrLoadModule('/src/data/pendingExercise.ts')
await server.close()

let passed = 0
let failed = 0
const check = (name, ok) => {
  if (ok) passed += 1
  else failed += 1
  if (!ok) console.log(`FAIL: ${name}`)
}

const sample = {
  gameId: 'abc123',
  ply: 17,
  fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
  best: 'Qh5',
  bestUci: 'd1h5',
  played: 'Qg4',
  playedUci: 'd1g4',
  opponent: 'Dubois',
  category: 'mistake',
  loss: 12,
}

// 1. Sans exercice en attente : null.
check('aucun exercice en attente → null', takePendingExercise() === null)

// 2. Aller-retour complet.
savePendingExercise(sample)
const taken = takePendingExercise()
check('aller-retour complet', taken !== null && taken.fen === sample.fen && taken.bestUci === sample.bestUci && taken.opponent === 'Dubois' && taken.category === 'mistake' && taken.loss === 12)

// 3. L'exercice est consommé une seule fois.
check('consommation unique', takePendingExercise() === null)

// 4. JSON corrompu → null, pas d'exception.
sessionStorage.setItem('tempo.pending-exercise', '{oops')
check('JSON corrompu → null', takePendingExercise() === null)

// 5. Champs manquants → null.
sessionStorage.setItem('tempo.pending-exercise', JSON.stringify({ fen: 'x' }))
check('champs manquants → null', takePendingExercise() === null)

// 6. Un exercice sauvé écrase le précédent.
savePendingExercise({ ...sample, opponent: 'Martin' })
check('le dernier sauvé gagne', takePendingExercise()?.opponent === 'Martin')

console.log(`${passed} assertions passed, ${failed} failed`)
if (failed > 0) process.exit(1)
