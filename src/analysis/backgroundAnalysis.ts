import type { ChessComGame } from '../chess/chesscom'
import { StockfishEngine } from '../engine/stockfish'
import { analyzeGame, reusableAnalysis } from './analyze'
import { loadGames, saveGamesAndWait } from '../data/games'

/**
 * File d'analyse qui continue quand on change de page. Chaque partie est enregistrée dès
 * qu'elle est finie : relancer la file reprend là où elle s'était arrêtée.
 */
export interface BackgroundState {
  status: 'idle' | 'running' | 'paused' | 'done' | 'error'
  done: number
  total: number
  failed: number
}

let state: BackgroundState = { status: 'idle', done: 0, total: 0, failed: 0 }
const listeners = new Set<() => void>()
/** Change à chaque démarrage ou pause : une ancienne boucle s'arrête d'elle-même. */
let generation = 0
let engine: StockfishEngine | null = null

function update(next: Partial<BackgroundState>): void {
  state = { ...state, ...next }
  listeners.forEach((listener) => listener())
}

export const getBackgroundState = () => state
export function subscribeBackground(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function pauseBackground(): void {
  if (state.status !== 'running') return
  generation += 1
  engine?.terminate()
  engine = null
  update({ status: 'paused' })
}

/** Parties pas encore analysées avec les réglages actuels, les plus récentes d'abord. */
export function pendingGames(games: ChessComGame[]): ChessComGame[] {
  const stored = loadGames()
  return games.filter((game) => !reusableAnalysis(stored, game.url)).sort((a, b) => b.end_time - a.end_time)
}

export async function startBackground(games: ChessComGame[], pseudo: string): Promise<void> {
  if (state.status === 'running') return
  const run = ++generation
  const queue = pendingGames(games)
  const user = pseudo.trim().toLowerCase()
  update({ status: 'running', done: 0, total: queue.length, failed: 0 })
  let current: StockfishEngine | null = null
  try {
    for (const game of queue) {
      if (run !== generation) return
      // Une autre page a pu analyser cette partie entre-temps.
      if (reusableAnalysis(loadGames(), game.url)) {
        update({ done: state.done + 1 })
        continue
      }
      if (!current) {
        current = engine = new StockfishEngine()
        await current.init()
        if (run !== generation) return
      }
      try {
        const color = game.white.username.trim().toLowerCase() === user ? 'white' : 'black'
        const analyzed = await analyzeGame(current, game, color, () => {})
        if (run !== generation) return
        try {
          await saveGamesAndWait([analyzed])
        } catch {
          // Stockage plein : continuer ne ferait que perdre du calcul.
          update({ status: 'error' })
          return
        }
        update({ done: state.done + 1 })
      } catch {
        if (run !== generation) return
        // Partie illisible ou moteur bloqué : on repart avec un moteur neuf.
        update({ done: state.done + 1, failed: state.failed + 1 })
        current.terminate()
        current = engine = null
      }
    }
    if (run === generation) update({ status: 'done' })
  } catch {
    if (run === generation) update({ status: 'error' })
  } finally {
    current?.terminate()
  }
}
