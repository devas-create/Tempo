import { gameAccuracy } from './metrics'
import { winPercent } from './winPercent'
import type { AnalyzedGame } from '../data/games'

/** À partir de ces chances de gain, la position est dite gagnante (et perdante en miroir). */
export const WINNING_CHANCES = 80

export interface KeyGame {
  id: string
  opponent: string
  date: string
  /** Demi-coup où l'avantage (ou le danger) a été le plus grand. */
  ply: number
}

export interface DeepStats {
  /** Parties analysées avec une courbe d'évaluation. */
  games: number
  accuracy: number | null
  /** Parties où j'ai eu une position gagnante. */
  winning: number
  converted: number
  /** Gagnantes mais pas gagnées, les plus récentes d'abord. */
  wasted: KeyGame[]
  /** Parties où j'ai eu une position perdante. */
  losing: number
  saved: number
  rescued: KeyGame[]
}

/**
 * Le plus haut niveau tenu sur deux positions de suite : un pic isolé, souvent dû
 * à une pièce prise puis aussitôt reprise, ne compte pas comme un avantage.
 */
function peak(chances: number[]): { value: number; ply: number } {
  let best = { value: 0, ply: 0 }
  for (let i = 0; i + 1 < chances.length; i++) {
    const held = Math.min(chances[i], chances[i + 1])
    if (held > best.value) best = { value: held, ply: i }
  }
  return best
}

export function computeDeepStats(analyzed: AnalyzedGame[]): DeepStats {
  const games = analyzed
    .filter((game) => (game.allCp?.length ?? 0) > 1)
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
  const stats: DeepStats = { games: games.length, accuracy: null, winning: 0, converted: 0, wasted: [], losing: 0, saved: 0, rescued: [] }
  const accuracies: number[] = []

  for (const game of games) {
    const accuracy = gameAccuracy(game)
    if (accuracy !== null) accuracies.push(accuracy)
    const mine = game.allCp!.map((cp) => winPercent(game.color === 'white' ? cp : -cp))
    const key = (ply: number): KeyGame => ({ id: game.id, opponent: game.opponent, date: game.date, ply })

    const best = peak(mine)
    if (best.value >= WINNING_CHANCES) {
      stats.winning += 1
      if (game.result === 'win') stats.converted += 1
      else stats.wasted.push(key(best.ply))
    }
    const worst = peak(mine.map((value) => 100 - value))
    if (worst.value >= WINNING_CHANCES) {
      stats.losing += 1
      if (game.result !== 'loss') {
        stats.saved += 1
        stats.rescued.push(key(worst.ply))
      }
    }
  }
  if (accuracies.length) stats.accuracy = Math.round(accuracies.reduce((a, b) => a + b, 0) / accuracies.length)
  return stats
}
