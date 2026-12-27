import assert from 'node:assert/strict'
import { createServer } from 'vite'

const corpus = [
  {
    id: 'rook-passer-rook-behind',
    family: 'passed-pawn-and-rook-placement',
    status: 'positive-geometry',
    fen: '7k/8/8/P7/8/8/8/R3K3 w - - 0 1',
    expected: { whitePassed: ['a5'], whiteRookBehind: true },
  },
  {
    id: 'rook-passer-blocked-by-enemy-pawn',
    family: 'passed-pawn-and-rook-placement',
    status: 'negative-near-miss',
    fen: '7k/8/p7/P7/8/8/8/R3K3 w - - 0 1',
    expected: { whitePassed: [], whiteRookBehind: false },
  },
  {
    id: 'rook-open-file',
    family: 'rook-file-activity-evidence',
    status: 'positive-geometry',
    fen: '7k/8/8/8/8/8/8/R3K2R w - - 0 1',
    expected: { whiteRookFiles: ['open', 'open'] },
  },
  {
    id: 'rook-semi-open-file',
    family: 'rook-file-activity-evidence',
    status: 'positive-geometry',
    fen: '7k/8/8/8/8/8/P7/R3K2R w - - 0 1',
    expected: { whiteRookFiles: ['semi-open', 'open'] },
  },
  {
    id: 'lucena-structure-candidate-not-adjudicated',
    family: 'lucena-candidate',
    status: 'ambiguous-requires-independent-adjudication',
    fen: 'k7/2P5/2K5/8/8/8/8/R6r w - - 0 1',
    expected: { whitePassed: ['c7'] },
  },
  {
    id: 'philidor-structure-candidate-not-adjudicated',
    family: 'philidor-candidate',
    status: 'ambiguous-requires-independent-adjudication',
    fen: '8/8/r7/5k2/8/5K2/4P3/7R w - - 0 1',
    expected: { whiteRookFiles: ['semi-open'] },
  },
]

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})

try {
  const { analyzeRookEndgame } = await server.ssrLoadModule('/src/analysis/rookEndgame.ts')
  const results = corpus.map((entry) => {
    const profile = analyzeRookEndgame(entry.fen)
    assert.ok(profile, `Expected a rook-endgame profile for ${entry.id}`)
    if ('whitePassed' in entry.expected) {
      assert.deepEqual(profile.white.passedPawns, entry.expected.whitePassed, entry.id)
    }
    if ('whiteRookBehind' in entry.expected) {
      assert.equal(profile.white.rooks.some((rook) => rook.behindPassedPawn), entry.expected.whiteRookBehind, entry.id)
    }
    if ('whiteRookFiles' in entry.expected) {
      assert.deepEqual(profile.white.rooks.map((rook) => rook.fileStatus), entry.expected.whiteRookFiles, entry.id)
    }
    return { id: entry.id, family: entry.family, status: entry.status, validated: true }
  })
  console.log(JSON.stringify({
    label: 'rook-endgame reference corpus; geometry assertions only',
    scenarios: results.length,
    byStatus: Object.fromEntries([...new Set(results.map((item) => item.status))].map((status) => [status, results.filter((item) => item.status === status).length])),
    results,
  }, null, 2))
} finally {
  await server.close()
}
