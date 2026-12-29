import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})

// Le fou gagne la dame après un coup silencieux. Le gain matériel est réel,
// mais il ne transforme pas le coup en promotion ni en échec double.
const FEN = '3q2k1/5ppp/8/8/8/8/5PPP/2B3K1 w - - 0 1'
const PV = ['c1g5', 'h7h6', 'g5d8']

try {
  const { motifProven } = await server.ssrLoadModule('/src/analysis/motifProof.ts')

  assert.equal(motifProven(FEN, PV, 0, 'quiet-move'), true,
    'la ligne prouve que le coup silencieux menace puis gagne la dame')
  assert.equal(motifProven(FEN, PV, 0, 'promotion'), false,
    'un gain matériel ne prouve pas une promotion')
  assert.equal(motifProven(FEN, PV, 0, 'double-check'), false,
    'un gain matériel ne prouve pas un échec double')

  console.log('motif proof causality: all assertions passed')
} finally {
  await server.close()
}
