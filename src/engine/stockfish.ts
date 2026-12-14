export interface EngineScore {
  cp: number
  mate: number | null
  best?: string
}

interface Waiter {
  test: (line: string) => boolean
  resolve: (line: string) => void
  timer: number
}

const MATE_CP = 10000

export class StockfishEngine {
  private worker: Worker
  private waiters: Waiter[] = []
  private lastInfoLine = ''

  constructor() {
    this.worker = new Worker(`${import.meta.env.BASE_URL}engine/stockfish.asm.js`)
    this.worker.onmessage = (e: MessageEvent) => {
      const data: unknown = e.data
      const line =
        typeof data === 'string' ? data : typeof (data as { data?: unknown })?.data === 'string' ? (data as { data: string }).data : ''
      if (!line) return
      if (line.startsWith('info')) this.lastInfoLine = line
      const i = this.waiters.findIndex((w) => w.test(line))
      if (i !== -1) {
        const w = this.waiters.splice(i, 1)[0]
        clearTimeout(w.timer)
        w.resolve(line)
      }
    }
  }

  private waitFor(test: (line: string) => boolean, timeoutMs: number): Promise<string> {
    return new Promise<string>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        const i = this.waiters.findIndex((w) => w.timer === timer)
        if (i !== -1) this.waiters.splice(i, 1)
        reject(new Error('engine timeout'))
      }, timeoutMs)
      this.waiters.push({ test, resolve, timer })
    })
  }

  async init(): Promise<void> {
    this.worker.postMessage('uci')
    await this.waitFor((l) => l === 'uciok', 20000)
    this.worker.postMessage('isready')
    await this.waitFor((l) => l === 'readyok', 20000)
  }

  async evalPosition(fen: string, depth = 10): Promise<EngineScore> {
    this.lastInfoLine = ''
    this.worker.postMessage('position fen ' + fen)
    this.worker.postMessage('go depth ' + depth)
    const bm = await this.waitFor((l) => l.startsWith('bestmove'), 60000)
    const best = bm.split(' ')[1]
    const bestUci = best && best !== '(none)' ? best : undefined
    const m = this.lastInfoLine.match(/score (cp|mate) (-?\d+)/)
    if (!m) return { cp: 0, mate: null, best: bestUci }
    const v = parseInt(m[2], 10)
    return m[1] === 'cp' ? { cp: v, mate: null, best: bestUci } : { cp: 0, mate: v, best: bestUci }
  }

  terminate(): void {
    this.worker.terminate()
  }
}

export function toWhiteCp(score: EngineScore, sideToMove: 'w' | 'b'): number {
  if (score.mate !== null) {
    const winning = score.mate > 0
    return sideToMove === 'w' === winning ? MATE_CP : -MATE_CP
  }
  return sideToMove === 'w' ? score.cp : -score.cp
}
