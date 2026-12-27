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
    const pending: Promise<StockfishEngine> = e.init().then(() => {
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
  // Mat déjà donné (0) : le signe ne tient que dans whiteCp (±10000), pas dans « mat en 0 ».
  const mate = score.mate === null || score.mate === 0 ? null : turn === 'w' ? score.mate : -score.mate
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
  if (Math.abs(ev.whiteCp) >= 10000) return '#'
  const v = ev.whiteCp / 100
  return (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(1)
}

/** Choisit les candidats d'un bot sans qu'une analyse live puisse annuler son tour. */
export function chooseBotMove(fen: string, depth: number, skillLevel: number, multiPv = 1): Promise<import('./stockfish').EngineScore> {
  const run = async (): Promise<import('./stockfish').EngineScore> => {
    const e = await getEngine()
    const result = await e.evalPosition(fen, depth, skillLevel, multiPv)
    if (!result.best) throw new Error('engine returned no legal move')
    return result
  }
  // Un tour de bot est une action de jeu : il est sérialisé avec les analyses,
  // mais n'utilise pas leur mécanisme d'annulation « dernière demande gagnante ».
  const p = chain.then(run, run)
  chain = p.catch(() => undefined)
  return p
}
