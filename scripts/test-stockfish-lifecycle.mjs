import assert from 'node:assert/strict'
import { createServer } from 'vite'

class FakeWorker {
  static instances = []
  onmessage = null
  onerror = null
  terminated = false
  messages = []

  constructor(url) {
    this.url = url
    FakeWorker.instances.push(this)
  }

  postMessage(message) {
    this.messages.push(message)
  }

  terminate() {
    this.terminated = true
  }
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
})

try {
  const { StockfishEngine } = await server.ssrLoadModule('/src/engine/stockfish.ts')
  const engine = new StockfishEngine()
  const worker = FakeWorker.instances.at(-1)
  const pending = engine.evalPosition('startpos-fen')
  assert.deepEqual(worker.messages, ['position fen startpos-fen', 'go depth 10'])

  engine.terminate()
  await assert.rejects(pending, /engine terminated/)
  assert.equal(worker.terminated, true)

  // Un worker interrompu ne doit pas laisser un handshake suspendu pendant plusieurs secondes.
  const second = new StockfishEngine()
  const handshake = second.init()
  second.terminate()
  await assert.rejects(handshake, /engine terminated/)
  assert.equal(FakeWorker.instances.length, 2, 'termination must not spawn the asm fallback')

  // Un échec du worker WASM puis du worker ASM doit nettoyer le dernier worker.
  const { getEngine } = await server.ssrLoadModule('/src/engine/shared.ts')
  const failedInitialization = getEngine()
  const wasmWorker = FakeWorker.instances.at(-1)
  wasmWorker.onerror?.({})
  await new Promise((resolve) => setImmediate(resolve))
  const asmWorker = FakeWorker.instances.at(-1)
  assert.notEqual(asmWorker, wasmWorker)
  asmWorker.onerror?.({})
  await assert.rejects(failedInitialization, /engine worker error/)
  assert.equal(asmWorker.terminated, true, 'failed shared initialization must terminate its worker')

  console.log('Stockfish worker lifecycle checks: 8 assertions passed')
} finally {
  await server.close()
}
