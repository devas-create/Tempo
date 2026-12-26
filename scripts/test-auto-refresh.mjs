// Tests de l'état de mise à jour automatique (fenêtre de six heures, horodatage).
import assert from 'node:assert/strict'
import { createServer } from 'vite'

const values = new Map()
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key) => (values.has(key) ? values.get(key) : null),
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  },
})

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
const ok = (condition, message) => {
  checks += 1
  assert.ok(condition, message)
}

try {
  const storage = await server.ssrLoadModule('/src/data/storage.ts')
  const autoRefresh = await server.ssrLoadModule('/src/data/autoRefresh.ts')
  await storage.removeItems([autoRefresh.AUTO_REFRESH_KEY])

  // 1. Jamais vérifié : la mise à jour auto est autorisée.
  equal(autoRefresh.lastAutoCheck(), 0, 'aucun horodatage stocké au départ')
  ok(autoRefresh.shouldAutoRefresh(), 'première visite : vérification autorisée')

  // 2. Un horodatage récent bloque une nouvelle vérification.
  const now = Date.now()
  await autoRefresh.markAutoChecked(now)
  equal(autoRefresh.lastAutoCheck(), now, "l'horodatage est conservé")
  equal(autoRefresh.shouldAutoRefresh(now), false, 'vérifier il y a moins de six heures : bloqué')
  equal(autoRefresh.shouldAutoRefresh(now + autoRefresh.AUTO_REFRESH_INTERVAL - 1), false, 'juste avant six heures : bloqué')

  // 3. Après la fenêtre, la vérification est à nouveau autorisée.
  equal(autoRefresh.shouldAutoRefresh(now + autoRefresh.AUTO_REFRESH_INTERVAL), true, 'après six heures : autorisé')

  // 4. Une valeur corrompue est ignorée, pas plantée.
  storage.setItem(autoRefresh.AUTO_REFRESH_KEY, 'pas-un-nombre')
  equal(autoRefresh.lastAutoCheck(), 0, 'valeur corrompue traitée comme absence')
  ok(autoRefresh.shouldAutoRefresh(), 'donnée corrompue : on retente')

  await storage.removeItems([autoRefresh.AUTO_REFRESH_KEY])
  console.log(`${checks} assertions passed`)
} finally {
  await server.close()
}
