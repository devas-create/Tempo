// Tests de l'historique du labo parties réelles (stockage local, progression des mesures).
// Le module passe par le repli localStorage : on fournit une implémentation en mémoire.
const store = new Map()
globalThis.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => { store.set(key, value) },
  removeItem: (key) => { store.delete(key) },
}

import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  root: new URL('../', import.meta.url).pathname,
  logLevel: 'error',
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})

const { ENGINE_CORPUS_HISTORY_KEY, loadEngineCorpusRuns, recordEngineCorpusRun, previousEngineCorpusRun, corpusRunDelta } = await server.ssrLoadModule('/src/data/engineCorpusHistory.ts')
const { DIAGNOSTIC_THEME_IDS } = await server.ssrLoadModule('/src/analysis/skillDiagnostics.ts')
await server.close()

const summary = (flagged) => {
  const rows = {}
  for (const theme of DIAGNOSTIC_THEME_IDS) rows[theme] = { flagged, proved: Math.floor(flagged / 2), noise: flagged - Math.floor(flagged / 2) }
  rows.engineQuietTotal = 103
  rows.engineQuietDetected = 9
  return rows
}

// 1. Historique vide au départ.
assert.deepEqual(loadEngineCorpusRuns(), [], 'aucune mesure au départ')

// 2. Enregistrement puis relecture.
const first = await recordEngineCorpusRun(1000, summary(10))
assert.equal(typeof first.recordedAt, 'number')
assert.equal(loadEngineCorpusRuns().length, 1)
assert.equal(loadEngineCorpusRuns()[0].sampleCount, 1000)

// 3. Deuxième mesure : la précédente devient la base de comparaison.
await recordEngineCorpusRun(1056, summary(12))
const runs = loadEngineCorpusRuns()
assert.equal(runs.length, 2)
const previous = previousEngineCorpusRun(runs)
assert.ok(previous && previous.flagged === undefined, 'la base de comparaison est une mesure complète')
assert.equal(previous.sampleCount, 1000)
assert.equal(previousEngineCorpusRun([runs[0]]), null, 'une seule mesure : pas de point de comparaison')

// 4. Deltas par thème : différence actuelle − précédente, thèmes inchangés absents.
const delta = corpusRunDelta(runs[1].summary, runs[0].summary)
assert.ok(Object.keys(delta).length > 0)
for (const theme of DIAGNOSTIC_THEME_IDS) {
  assert.equal(delta[theme].flagged, 2)
  assert.equal(delta[theme].proved, 1)
  assert.equal(delta[theme].noise, 1)
}

// 5. Mesure identique rapprochée (< 60 s) : dédupliquée, pas de croissance artificielle.
const before = loadEngineCorpusRuns().length
const deduped = await recordEngineCorpusRun(1056, summary(12))
assert.equal(loadEngineCorpusRuns().length, before, 'la mesure identique rapprochée ne duplique pas l’historique')
assert.equal(deduped.sampleCount, 1056)

// 6. Entrées corrompues dans le stockage : filtrées, pas d’exception.
const raw = JSON.parse(store.get(ENGINE_CORPUS_HISTORY_KEY))
raw.push({ recordedAt: 'pas un nombre' }, { recordedAt: Date.now(), sampleCount: -5 }, null)
store.set(ENGINE_CORPUS_HISTORY_KEY, JSON.stringify(raw))
assert.equal(loadEngineCorpusRuns().length, before, 'les mesures invalides sont ignorées')

// 7. L'historique est plafonné : les mesures les plus anciennes sortent d'abord.
for (let i = 0; i < 55; i += 1) {
  await recordEngineCorpusRun(1000 + i, summary(10 + i))
}
const capped = loadEngineCorpusRuns()
assert.equal(capped.length, 50, 'l’historique garde au plus 50 mesures')
assert.ok(capped[capped.length - 1].recordedAt >= capped[0].recordedAt, 'tri chronologique')

console.log('engine corpus history: all assertions passed')
