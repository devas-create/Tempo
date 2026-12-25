import type { AnalyzedGame } from '../data/games'
import { winPercent } from './winPercent'

export type TimeBucket = 'pressed' | 'fast' | 'thought'

/** Seuils : moins de 10 % du temps de départ = pressé ; 5 s ou moins = joué vite. */
export const PRESSED_SHARE = 0.1
export const FAST_SECONDS = 5
/** Les premiers coups sont souvent récités : les jouer vite n'est pas un défaut. */
export const OPENING_PLIES = 12
export const MIN_BUCKET_MOVES = 30

export interface BucketStat {
  moves: number
  errors: number
}

export type TimeStats = Record<TimeBucket, BucketStat> & { games: number }

/** Part des coups qui sont des erreurs (≥ 20 points de chances de gain perdus), selon le temps. */
export function computeTimeStats(games: AnalyzedGame[]): TimeStats {
  const stats: TimeStats = {
    pressed: { moves: 0, errors: 0 },
    fast: { moves: 0, errors: 0 },
    thought: { moves: 0, errors: 0 },
    games: 0,
  }
  for (const game of games) {
    let counted = false
    const sign = game.color === 'white' ? 1 : -1
    for (const move of game.moves ?? []) {
      if (move.ply < OPENING_PLIES) continue
      if (move.spentSeconds === undefined || move.clockBefore === undefined || !move.baseSeconds) continue
      const bucket: TimeBucket = move.clockBefore <= move.baseSeconds * PRESSED_SHARE
        ? 'pressed'
        : move.spentSeconds <= FAST_SECONDS ? 'fast' : 'thought'
      stats[bucket].moves += 1
      if (winPercent(move.beforeCp * sign) - winPercent(move.afterCp * sign) >= 20) stats[bucket].errors += 1
      counted = true
    }
    if (counted) stats.games += 1
  }
  return stats
}
