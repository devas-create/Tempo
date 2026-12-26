import assert from 'node:assert/strict'
import { createServer } from 'vite'

class FakeWorker {
  onmessage = null
  onerror = null
  terminated = false
  messages = []

  postMessage(message) {
    this.messages.push(message)
    if (message === 'uci') queueMicrotask(() => this.onmessage?.({ data: 'uciok' }))
    if (message === 'isready') queueMicrotask(() => this.onmessage?.({ data: 'readyok' }))
    if (message.startsWith('go depth ')) {
      queueMicrotask(() => {
        this.onmessage?.({ data: 'info depth 1 score cp 35 pv e2e4' })
        this.onmessage?.({ data: 'bestmove e2e4' })
      })
    }
  }

  terminate() { this.terminated = true }
}

Object.defineProperty(globalThis, 'window', {
  configurable: true,
  value: { location: { href: 'http://localhost/' }, setTimeout, clearTimeout },
})
Object.defineProperty(globalThis, 'Worker', { configurable: true, value: FakeWorker })

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})

try {
  const { chooseBotMove, liveEval } = await server.ssrLoadModule('/src/engine/shared.ts')
  const botMove = chooseBotMove('startpos', 5, 0)
  // Une analyse plus récente ne doit pas annuler un coup de bot déjà placé dans la file.
  const analysis = liveEval('startpos', 8)
  const [move, evaluation] = await Promise.all([botMove, analysis])
  assert.equal(move.best, 'e2e4')
  assert.equal(move.lines?.[0]?.best, 'e2e4')
  assert.equal(evaluation.whiteCp, 35)
  assert.equal(evaluation.bestUci, 'e2e4')
  console.log('Bot/analysis queue checks: 3 assertions passed')
} finally {
  await server.close()
}
