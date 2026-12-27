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
  optimizeDeps: { noDiscovery: true },
})

try {
  const { StockfishEngine } = await server.ssrLoadModule('/src/engine/stockfish.ts')
  const engine = new StockfishEngine()
  const worker = FakeWorker.instances.at(-1)
  const pending = engine.evalPosition('startpos-fen')
  assert.deepEqual(worker.messages, ['setoption name Skill Level value 20', 'setoption name MultiPV value 1', 'position fen startpos-fen', 'go depth 10'])

  engine.terminate()
  await assert.rejects(pending, /engine terminated/)
  assert.equal(worker.terminated, true)


  // MultiPV exposes several legal candidate lines for personality-based selection.
  const multiEngine = new StockfishEngine()
  const multiWorker = FakeWorker.instances.at(-1)
  const multiPromise = multiEngine.evalPosition('multi-fen', 8, 20, 3)
  multiWorker.onmessage?.({ data: 'id name Stockfish 17.1' })
  assert.ok(multiWorker.messages.includes('setoption name MultiPV value 3'))
  multiWorker.onmessage?.({ data: 'info depth 8 multipv 1 score cp 100 pv e2e4 e7e5' })
  multiWorker.onmessage?.({ data: 'info depth 8 multipv 2 score cp 70 pv d2d4 d7d5' })
  multiWorker.onmessage?.({ data: 'bestmove e2e4' })
  const multiResult = await multiPromise
  assert.equal(multiResult.lines?.length, 2)
  assert.equal(multiEngine.engineName, 'Stockfish 17.1', 'UCI engine identity must be captured')
  assert.equal(multiEngine.kind, 'wasm', 'the active backend must be identifiable')
  assert.equal(multiResult.lines?.[1].best, 'd2d4')
  const resetPromise = multiEngine.evalPosition('reset-fen', 8, 20)
  assert.ok(multiWorker.messages.includes('setoption name MultiPV value 1'))
  multiWorker.onmessage?.({ data: 'info depth 8 score cp 50 pv g1f3' })
  multiWorker.onmessage?.({ data: 'bestmove g1f3' })
  const resetResult = await resetPromise
  assert.equal(resetResult.best, 'g1f3')
  multiEngine.terminate()
  console.log('Stockfish MultiPV checks: 3 assertions passed')

  // Un worker interrompu ne doit pas laisser un handshake suspendu pendant plusieurs secondes.
  const workersBeforeSecond = FakeWorker.instances.length
  const second = new StockfishEngine()
  const handshake = second.init()
  second.terminate()
  await assert.rejects(handshake, /engine terminated/)
  assert.equal(FakeWorker.instances.length, workersBeforeSecond + 1, 'termination must not spawn the asm fallback')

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

  // Une comparaison de deux positions doit être traitée comme un seul groupe.
  const { liveEvalBatch } = await server.ssrLoadModule('/src/engine/shared.ts')
  const batchPromise = liveEvalBatch(['fen-best', 'fen-played'])
  await new Promise((resolve) => setImmediate(resolve))
  const batchWorker = FakeWorker.instances.at(-1)
  batchWorker.onmessage?.({ data: 'uciok' })
  await new Promise((resolve) => setImmediate(resolve))
  batchWorker.onmessage?.({ data: 'readyok' })
  const waitFor = async (message) => {
    for (let index = 0; index < 20 && !batchWorker.messages.includes(message); index += 1) {
      await new Promise((resolve) => setImmediate(resolve))
    }
    assert.ok(batchWorker.messages.includes(message), 'expected worker message: ' + message)
  }
  await waitFor('position fen fen-best')
  batchWorker.onmessage?.({ data: 'info depth 1 score cp 40 pv e2e4' })
  batchWorker.onmessage?.({ data: 'bestmove e2e4' })
  await waitFor('position fen fen-played')
  batchWorker.onmessage?.({ data: 'info depth 1 score cp 25 pv d2d4' })
  batchWorker.onmessage?.({ data: 'bestmove d2d4' })
  const batchResults = await batchPromise
  assert.equal(batchResults.length, 2, 'the batch must return both evaluations')
  assert.equal(batchResults[0].whiteCp, 40, 'the first position score must be preserved')
  assert.equal(batchResults[1].whiteCp, 25, 'the second position score must be preserved')
  assert.equal(batchWorker.messages.includes('position fen fen-played'), true, 'the second position must be evaluated after the first')
  console.log('Stockfish live evaluation batch checks: 4 assertions passed')

  // Mat et pat : aucune variante sur la position finale, ce n'est pas une panne.
  const { toWhiteCp } = await server.ssrLoadModule('/src/engine/stockfish.ts')
  const terminalEngine = new StockfishEngine()
  const terminalWorker = FakeWorker.instances.at(-1)
  for (const [info, mate, whiteCp] of [['info depth 0 score mate 0', 0, -10000], ['info depth 0 score cp 0', null, 0]]) {
    const terminal = terminalEngine.evalPosition('terminal-fen', 12)
    terminalWorker.onmessage?.({ data: info })
    terminalWorker.onmessage?.({ data: 'bestmove (none)' })
    const score = await terminal
    assert.equal(score.mate, mate)
    assert.equal(score.best, undefined)
    assert.equal(toWhiteCp(score, 'w'), whiteCp)
  }
  const silent = terminalEngine.evalPosition('silent-fen', 12)
  terminalWorker.onmessage?.({ data: 'bestmove (none)' })
  await assert.rejects(silent, /no score/)
  terminalEngine.terminate()
  console.log('Stockfish terminal position checks: 7 assertions passed')

  console.log('Stockfish worker lifecycle checks: 8 assertions passed')
} finally {
  await server.close()
}
