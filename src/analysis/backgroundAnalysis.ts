import type { ChessComGame } from '../chess/chesscom'
import { StockfishEngine } from '../engine/stockfish'
import { analyzeGame, needsRefine, refineGame, reusableAnalysis } from './analyze'
import { loadGames, saveGamesAndWait } from '../data/games'

/**
 * File d'analyse qui continue quand on change de page. Chaque partie est enregistrée dès
 * qu'elle est finie : relancer la file reprend là où elle s'était arrêtée.
 * Une fois les analyses rapides faites, un second passage les affine une à une.
 */
export interface BackgroundState {
  status: 'idle' | 'running' | 'paused' | 'done' | 'error'
  done: number
  total: number
  failed: number
  /** « analyze » : analyse rapide de nouvelles parties ; « refine » : second passage. */
  phase: 'analyze' | 'refine'
}

const PAUSE_KEY = 'tempo.refinePaused'

/** Une pause demandée par le joueur tient jusqu'à ce qu'il relance, même après rechargement. */
function setUserPause(paused: boolean): void {
  try {
    if (paused) localStorage.setItem(PAUSE_KEY, '1')
    else localStorage.removeItem(PAUSE_KEY)
  } catch {
    // Stockage indisponible : la pause vaut pour cette visite seulement.
  }
}
function userPaused(): boolean {
  try { return localStorage.getItem(PAUSE_KEY) === '1' } catch { return false }
}

let state: BackgroundState = { status: 'idle', done: 0, total: 0, failed: 0, phase: 'analyze' }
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

function stop(status: BackgroundState['status']): void {
  generation += 1
  engine?.terminate()
  engine = null
  update({ status })
}

export function pauseBackground(): void {
  setUserPause(true)
  if (state.status === 'running') stop('paused')
}

/** Libère le processeur pour une page qui en a besoin, sans compter comme une pause du joueur. */
export function interruptRefine(): void {
  if (state.status === 'running' && state.phase === 'refine') stop('idle')
}

export const unrefinedCount = () => loadGames().filter(needsRefine).length

/** Affine les parties déjà analysées, les plus récentes d'abord. */
export async function startRefine({ resume = false } = {}): Promise<void> {
  if (resume) setUserPause(false)
  if (state.status === 'running' || userPaused()) return
  const queue = loadGames().filter(needsRefine).sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
  if (queue.length === 0) return
  const run = ++generation
  update({ status: 'running', phase: 'refine', done: 0, total: queue.length, failed: 0 })
  let current: StockfishEngine | null = null
  try {
    for (const { id } of queue) {
      if (run !== generation) return
      // Relue à chaque tour : elle a pu être supprimée ou ré-importée entre-temps.
      const game = loadGames().find((item) => item.id === id)
      if (!game || !needsRefine(game)) {
        update({ done: state.done + 1 })
        continue
      }
      if (!current) {
        current = engine = new StockfishEngine()
        await current.init()
        if (run !== generation) return
      }
      try {
        const refined = await refineGame(current, game)
        if (run !== generation) return
        try {
          await saveGamesAndWait([refined])
        } catch {
          update({ status: 'error' })
          return
        }
        update({ done: state.done + 1 })
      } catch {
        if (run !== generation) return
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

/** Parties pas encore analysées avec les réglages actuels, les plus récentes d'abord. */
export function pendingGames(games: ChessComGame[]): ChessComGame[] {
  const stored = loadGames()
  return games.filter((game) => !reusableAnalysis(stored, game.url)).sort((a, b) => b.end_time - a.end_time)
}

export async function startBackground(games: ChessComGame[], pseudo: string): Promise<void> {
  setUserPause(false)
  // De nouvelles parties passent avant l'affinage.
  interruptRefine()
  if (state.status === 'running') return
  const run = ++generation
  const queue = pendingGames(games)
  const user = pseudo.trim().toLowerCase()
  update({ status: 'running', phase: 'analyze', done: 0, total: queue.length, failed: 0 })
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
  if (run === generation && state.status === 'done') await startRefine()
}
