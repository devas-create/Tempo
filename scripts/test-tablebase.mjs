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

let fetchCalls = 0
let fetchHandler = async () => ({ ok: false, json: async () => ({}) })
globalThis.fetch = async (...args) => {
  fetchCalls += 1
  return fetchHandler(...args)
}

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})

const BLACK_TO_MOVE_LOSING = '8/8/8/8/8/6k1/6Q1/6K1 b - - 0 1'
const WHITE_TO_MOVE_DRAW = '8/8/8/8/8/6k1/8/6K1 w - - 0 1'

try {
  const storage = await server.ssrLoadModule('/src/data/storage.ts')
  await storage.initStorage()
  const { getTablebase, getCachedTablebase, isTablebaseResult, TABLEBASE_CACHE_KEY } = await server.ssrLoadModule('/src/analysis/tablebase.ts')

  // FEN invalide : null, aucune requête.
  fetchCalls = 0
  assert.equal(await getTablebase('not-a-fen', true), null)
  assert.equal(fetchCalls, 0, 'invalid FEN must not trigger a network request')
  assert.equal(getCachedTablebase('not-a-fen'), null)

  // Hors ligne et sans cache : null, aucune requête.
  fetchCalls = 0
  assert.equal(await getTablebase(BLACK_TO_MOVE_LOSING, false), null)
  assert.equal(fetchCalls, 0, 'online=false must not trigger a network request')

  // En ligne, succès : normalisation du point de vue Blancs + cache.
  fetchHandler = async () => ({ ok: true, json: async () => ({ category: 'loss', dtz: -12 }) })
  fetchCalls = 0
  const result = await getTablebase(BLACK_TO_MOVE_LOSING, true)
  assert.equal(fetchCalls, 1)
  assert.equal(result.sideToMove, 'black')
  assert.equal(result.category, 'loss')
  assert.equal(result.dtz, -12)
  assert.equal(result.whiteCategory, 'win', 'black to move and losing means White win')
  assert.equal(result.whiteDtz, 12, 'DTZ sign flips from White perspective')
  assert.ok(isTablebaseResult(result))
  assert.ok(values.get(TABLEBASE_CACHE_KEY), 'result must be persisted in the local cache')

  // Cache : disponible hors ligne, sans nouvelle requête.
  fetchCalls = 0
  const cached = await getTablebase(BLACK_TO_MOVE_LOSING, false)
  assert.equal(fetchCalls, 0, 'cached result must not trigger a network request')
  assert.deepEqual(cached, result)
  assert.deepEqual(getCachedTablebase(BLACK_TO_MOVE_LOSING), result)

  // Normalisation d'une position nulle aux Blancs au trait.
  fetchHandler = async () => ({ ok: true, json: async () => ({ category: 'draw', dtz: 0 }) })
  const draw = await getTablebase(WHITE_TO_MOVE_DRAW, true)
  assert.equal(draw.sideToMove, 'white')
  assert.equal(draw.whiteCategory, 'draw')
  assert.equal(draw.whiteDtz, 0)

  // Échec réseau : null, pas de pollution du cache.
  fetchHandler = async () => { throw new Error('offline') }
  assert.equal(await getTablebase('8/8/8/8/8/7k/8/6K1 w - - 0 1', true), null)

  // Réponse HTTP non OK : null.
  fetchHandler = async () => ({ ok: false, json: async () => ({}) })
  assert.equal(await getTablebase('8/8/8/8/8/7k/8/6K1 b - - 0 1', true), null)

  // Réponse invalide (catégorie absente) : null.
  fetchHandler = async () => ({ ok: true, json: async () => ({ foo: 'bar' }) })
  assert.equal(await getTablebase('8/8/8/8/8/6k1/8/5K2 w - - 0 1', true), null)

  // Garde-fou de forme.
  assert.equal(isTablebaseResult({ sideToMove: 'white', category: 'win', dtz: 1, whiteCategory: 'win', whiteDtz: 1 }), true)
  assert.equal(isTablebaseResult({ sideToMove: 'white' }), false)
  assert.equal(isTablebaseResult(null), false)

  console.log('tablebase: all assertions passed')
} finally {
  await server.close()
}
