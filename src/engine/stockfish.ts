export interface EngineScore {
  cp: number
  mate: number | null
  best?: string
  /** Variante principale UCI fournie par Stockfish, depuis la position évaluée. */
  pv?: string[]
  /** Profondeur réellement atteinte par la meilleure ligne retournée. */
  depth?: number
  /** Lignes candidates renvoyées par MultiPV, classées par score moteur. */
  lines?: Array<{ cp: number; mate: number | null; best: string; pv: string[] }>
}

interface Waiter {
  test: (line: string) => boolean
  resolve: (line: string) => void
  reject: (error: Error) => void
  timer: number
}

const MATE_CP = 10000

export class StockfishEngine {
  private worker: Worker
  private waiters: Waiter[] = []
  private lastInfoLines = new Map<number, { depth: number; line: string }>()
  private terminated = false

  /** Nom/version annoncés par le moteur via UCI, absent sur les anciens enregistrements. */
  engineName: string | null = null

  kind: 'wasm' | 'asm' = 'wasm'

  constructor() {
    this.worker = this.spawn('wasm')
  }

  // Moteur WebAssembly (rapide). Le repli asm.js sert si le navigateur ne peut pas le charger.
  private spawn(kind: 'wasm' | 'asm'): Worker {
    this.kind = kind
    this.engineName = null
    const base = new URL(import.meta.env.BASE_URL, window.location.href).href
    const w =
      kind === 'wasm'
        ? new Worker(`${base}engine/stockfish.js#${base}engine/stockfish.wasm`)
        : new Worker(`${base}engine/stockfish.asm.js`)
    w.onmessage = (e: MessageEvent) => {
      const data: unknown = e.data
      const line =
        typeof data === 'string' ? data : typeof (data as { data?: unknown })?.data === 'string' ? (data as { data: string }).data : ''
      if (!line) return
      const nameMatch = line.match(/^id name (.+)$/)
      if (nameMatch) this.engineName = nameMatch[1].trim()
      const depthMatch = line.match(/^info depth (\d+)\b/)
      if (depthMatch && /\bscore (?:cp|mate) -?\d+\b/.test(line)) {
        const infoDepth = Number(depthMatch[1])
        const multipv = Number(line.match(/\bmultipv (\d+)\b/)?.[1] ?? 1)
        const previous = this.lastInfoLines.get(multipv)
        if (!previous || infoDepth >= previous.depth) this.lastInfoLines.set(multipv, { depth: infoDepth, line })
      }
      const i = this.waiters.findIndex((x) => x.test(line))
      if (i !== -1) {
        const x = this.waiters.splice(i, 1)[0]
        clearTimeout(x.timer)
        x.resolve(line)
      }
    }
    w.onerror = () => {
      const pending = this.waiters.splice(0)
      pending.forEach((waiter) => {
        clearTimeout(waiter.timer)
        waiter.reject(new Error('engine worker error'))
      })
    }
    return w
  }

  private waitFor(test: (line: string) => boolean, timeoutMs: number): Promise<string> {
    return new Promise<string>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        const i = this.waiters.findIndex((w) => w.timer === timer)
        if (i !== -1) this.waiters.splice(i, 1)
        reject(new Error('engine timeout'))
      }, timeoutMs)
      this.waiters.push({ test, resolve, reject, timer })
    })
  }

  async init(): Promise<void> {
    try {
      await this.handshake(this.kind === 'wasm' ? 8000 : 20000)
    } catch (err) {
      if (this.terminated || this.kind === 'asm') throw err
      this.worker.terminate()
      this.waiters = []
      this.worker = this.spawn('asm')
      await this.handshake(20000)
    }
  }

  private async handshake(timeoutMs: number): Promise<void> {
    this.worker.postMessage('uci')
    await this.waitFor((l) => l === 'uciok', timeoutMs)
    this.worker.postMessage('isready')
    await this.waitFor((l) => l === 'readyok', timeoutMs)
  }

  async evalPosition(fen: string, depth = 10, skillLevel = 20, multiPv = 1): Promise<EngineScore> {
    this.worker.postMessage('setoption name Skill Level value ' + Math.max(0, Math.min(20, Math.round(skillLevel))))
    this.worker.postMessage('setoption name MultiPV value ' + Math.max(1, Math.min(5, Math.round(multiPv))))
    this.lastInfoLines.clear()
    this.worker.postMessage('position fen ' + fen)
    this.worker.postMessage('go depth ' + depth)
    const bm = await this.waitFor((l) => l.startsWith('bestmove'), 60000)
    const best = bm.split(' ')[1]
    const bestUci = best && best !== '(none)' ? best : undefined
    const lines = [...this.lastInfoLines.entries()]
      .sort(([a], [b]) => a - b)
      .flatMap(([, item]) => {
        const pvText = item.line.match(/\bpv\s+(.+)$/)?.[1]
        const score = item.line.match(/score (cp|mate) (-?\d+)/)
        if (!pvText || !score) return []
        const pv = pvText.trim().split(/\s+/).filter(Boolean)
        if (!pv[0]) return []
        const value = Number(score[2])
        return [{ cp: score[1] === 'cp' ? value : 0, mate: score[1] === 'mate' ? value : null, best: pv[0], pv }]
      })
    const primary = lines[0]
    if (!primary) {
      const terminal = bestUci ? null : this.terminalScore()
      if (terminal) return terminal
      throw new Error('engine returned no score')
    }
    return { ...primary, depth: this.lastInfoLines.get(1)?.depth, best: bestUci ?? primary.best, lines }
  }

  /**
   * Position finale (mat ou pat) : Stockfish répond « score mate 0 » ou « score cp 0 » sans
   * variante, puis « bestmove (none) ». C'est une évaluation valide, pas une panne.
   */
  private terminalScore(): EngineScore | null {
    const score = this.lastInfoLines.get(1)?.line.match(/^info depth 0 score (cp|mate) 0\b/)
    if (!score) return null
    return { cp: 0, mate: score[1] === 'mate' ? 0 : null, depth: 0, lines: [] }
  }

  terminate(): void {
    this.terminated = true
    this.worker.terminate()
    const pending = this.waiters.splice(0)
    pending.forEach((waiter) => {
      clearTimeout(waiter.timer)
      waiter.reject(new Error('engine terminated'))
    })
  }
}

export function toWhiteCp(score: EngineScore, sideToMove: 'w' | 'b'): number {
  if (score.mate !== null) {
    const winning = score.mate > 0
    return sideToMove === 'w' === winning ? MATE_CP : -MATE_CP
  }
  return sideToMove === 'w' ? score.cp : -score.cp
}
