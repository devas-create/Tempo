import { StockfishEngine, toWhiteCp } from './stockfish'
import { winPercent } from '../analysis/metrics'

// Un seul moteur partagé pour tout ce qui est « en direct » (analyse libre, exercices).
let engine: StockfishEngine | null = null
let ready: Promise<StockfishEngine> | null = null
let chain: Promise<unknown> = Promise.resolve()
let latestLiveEvalRequest = 0

export function getEngine(): Promise<StockfishEngine> {
  if (!ready) {
    const e = new StockfishEngine()
    let pending: Promise<StockfishEngine>
    pending = e.init().then(() => {
      engine = e
      return e
    }).catch((error) => {
      e.terminate()
      if (ready === pending) ready = null
      throw error
    })
    ready = pending
  }
  return ready
}

export interface LiveEval {
  whiteCp: number
  mate: number | null
  bestUci?: string
  turn: 'w' | 'b'
}

async function evaluateWithEngine(e: StockfishEngine, fen: string, depth: number): Promise<LiveEval> {
  const turn = fen.split(' ')[1] === 'b' ? 'b' : 'w'
  const score = await e.evalPosition(fen, depth)
  const mate = score.mate === null ? null : turn === 'w' ? score.mate : -score.mate
  return { whiteCp: toWhiteCp(score, turn), mate, bestUci: score.best, turn }
}

export function liveEval(fen: string, depth = 12): Promise<LiveEval> {
  const requestId = ++latestLiveEvalRequest
  const run = async (): Promise<LiveEval> => {
    if (requestId !== latestLiveEvalRequest) throw new Error('evaluation superseded')
    const e = await getEngine()
    if (requestId !== latestLiveEvalRequest) throw new Error('evaluation superseded')
    return evaluateWithEngine(e, fen, depth)
  }
  const p = chain.then(run, run)
  chain = p.catch(() => undefined)
  return p
}

export function liveEvalBatch(fens: string[], depth = 12): Promise<LiveEval[]> {
  const requestId = ++latestLiveEvalRequest
  const run = async (): Promise<LiveEval[]> => {
    if (requestId !== latestLiveEvalRequest) throw new Error('evaluation superseded')
    const e = await getEngine()
    if (requestId !== latestLiveEvalRequest) throw new Error('evaluation superseded')
    const results: LiveEval[] = []
    for (const fen of fens) results.push(await evaluateWithEngine(e, fen, depth))
    return results
  }
  const p = chain.then(run, run)
  chain = p.catch(() => undefined)
  return p
}

export const whiteWinPct = (cp: number) => winPercent(cp)
export const isReady = () => engine !== null

export function formatEval(ev: { whiteCp: number; mate: number | null }): string {
  if (ev.mate !== null) return (ev.mate > 0 ? '+' : '−') + 'M' + Math.abs(ev.mate)
  const v = ev.whiteCp / 100
  return (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(1)
}

/** Choisit un coup sans laisser les évaluations live annuler un tour de bot en attente. */
export function chooseBotMove(fen: string, depth: number, skillLevel: number): Promise<string> {
  const run = async (): Promise<string> => {
    const e = await getEngine()
    const result = await e.evalPosition(fen, depth, skillLevel)
    if (!result.best) throw new Error('engine returned no legal move')
    return result.best
  }
  // Les coups du bot sont des actions de jeu : ils doivent être sérialisés avec les analyses,
  // mais ne doivent pas être remplacés par la politique « dernière analyse gagnante ».
  const p = chain.then(run, run)
  chain = p.catch(() => undefined)
  return p
}
