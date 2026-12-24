import type { AnalyzedGame } from '../data/games'
import type { TrainingAttempt } from '../data/trainingProgress'
import type { BotGameRecord } from '../data/botGames'
import { computeTacticalRatings } from './tacticalRating'

/** Elo de référence des bots, aligné sur l'affichage de l'écran Jouer. */
export const BOT_ELO: Record<string, number> = {
  beginner: 800,
  casual: 1200,
  club: 1600,
  strong: 2000,
}

export type LevelSourceKey = 'games' | 'puzzles' | 'bots'

export interface LevelSource {
  key: LevelSourceKey
  /** Note estimée par ce signal seul, ou null si l'échantillon est trop petit. */
  value: number | null
  /** Nombre d'observations exploitables (parties notées, problèmes cotés, parties de bots). */
  samples: number
  /** Poids de confiance 0–1 : croît avec le nombre d'observations, plafonné. */
  weight: number
}

export type LevelConfidence = 'insufficient' | 'provisional' | 'fair' | 'solid'

export interface RealLevelEstimate {
  /** Niveau réel estimé (échelle Elo), ou null sans signal exploitable. */
  estimate: number | null
  /** Incertitude ±, en points Elo. Petite avec beaucoup de données, large sinon. */
  margin: number
  confidence: LevelConfidence
  sources: LevelSource[]
  /** Écart avec l'Elo Chess.com rapide, quand il est connu. */
  gap: number | null
}

export interface RealLevelInput {
  games: AnalyzedGame[]
  attempts: TrainingAttempt[]
  botGames: BotGameRecord[]
  chesscomRapid?: number | null
}

/** Poids de confiance d'un signal : n observations → poids 0–1, paliers honnêtes. */
function sampleWeight(samples: number, full: number, decent: number, minimal: number): number {
  if (samples >= full) return 1
  if (samples >= decent) return 0.7
  if (samples >= minimal) return 0.45
  return 0
}

/**
 * Note de performance d'un ensemble de parties contre des adversaires notés :
 * moyenne des Elo adverses corrigée par une approximation linéaire du score
 * (±400 points entre 0 % et 100 %, avant bornage). Ce n'est pas la formule Elo
 * logistique exacte de performance. Les parties sans Elo adverse connu sont ignorées.
 */
function performanceFromGames(games: AnalyzedGame[]): { value: number | null; samples: number } {
  const rated = games.filter((game) => Number.isFinite(game.oppRating) && (game.oppRating ?? 0) > 0)
  if (rated.length === 0) return { value: null, samples: 0 }
  const avgOpp = rated.reduce((sum, game) => sum + (game.oppRating ?? 0), 0) / rated.length
  const score = rated.reduce((sum, game) => sum + (game.result === 'win' ? 1 : game.result === 'draw' ? 0.5 : 0), 0)
  const value = clampRating(avgOpp + 400 * (2 * score - rated.length) / rated.length)
  return { value, samples: rated.length }
}

/**
 * Note issue des parties contre les bots : pour chaque difficulté, on inverse la
 * formule de score attendue (E = 1 / (1 + 10^((Rbot − R)/400))) avec le score observé.
 * Un échantillon parfait ou nul est borné à ±400 du bot, comme en performance.
 */
function performanceFromBots(botGames: BotGameRecord[]): { value: number | null; samples: number } {
  const byDifficulty = new Map<string, { score: number; games: number; elo: number }>()
  for (const game of botGames) {
    const elo = BOT_ELO[game.difficulty]
    if (!Number.isFinite(elo)) continue
    const bucket = byDifficulty.get(game.difficulty) ?? { score: 0, games: 0, elo }
    bucket.score += game.result === 'win' ? 1 : game.result === 'draw' ? 0.5 : 0
    bucket.games += 1
    byDifficulty.set(game.difficulty, bucket)
  }
  let weightedSum = 0
  let totalGames = 0
  for (const bucket of byDifficulty.values()) {
    const rate = Math.min(0.98, Math.max(0.02, bucket.score / bucket.games))
    const rating = clampRating(bucket.elo - 400 * Math.log10(1 / rate - 1))
    weightedSum += rating * bucket.games
    totalGames += bucket.games
  }
  if (totalGames === 0) return { value: null, samples: 0 }
  return { value: Math.round(weightedSum / totalGames), samples: totalGames }
}

/** Note tactique issue des problèmes cotés Lichess, fiable seulement au-delà de dix essais. */
function performanceFromPuzzles(attempts: TrainingAttempt[]): { value: number | null; samples: number } {
  const rated = attempts.filter((attempt) => Number.isFinite(attempt.puzzleRating))
  if (rated.length < 10) return { value: null, samples: rated.length }
  const overall = computeTacticalRatings(rated).overall
  if (!overall) return { value: null, samples: rated.length }
  return { value: overall.rating, samples: rated.length }
}

function clampRating(value: number): number {
  return Math.round(Math.min(3000, Math.max(400, value)))
}

/**
 * Estimation du niveau réel : moyenne pondérée des signaux disponibles, chacun
 * corrigé par sa confiance. L'Elo affiché mesure une population ; cette estimation
 * mesure ce que les observations de ce joueur disent de son niveau.
 */
export function estimateRealLevel(input: RealLevelInput): RealLevelEstimate {
  const gamesSignal = performanceFromGames(input.games)
  const botsSignal = performanceFromBots(input.botGames)
  const puzzlesSignal = performanceFromPuzzles(input.attempts)

  const sources: LevelSource[] = [
    {
      key: 'games',
      value: gamesSignal.value,
      samples: gamesSignal.samples,
      weight: gamesSignal.value === null ? 0 : sampleWeight(gamesSignal.samples, 15, 8, 3),
    },
    {
      key: 'bots',
      value: botsSignal.value,
      samples: botsSignal.samples,
      weight: botsSignal.value === null ? 0 : sampleWeight(botsSignal.samples, 15, 8, 3),
    },
    {
      key: 'puzzles',
      value: puzzlesSignal.value,
      samples: puzzlesSignal.samples,
      weight: puzzlesSignal.value === null ? 0 : sampleWeight(puzzlesSignal.samples, 60, 30, 10),
    },
  ]

  const active = sources.filter((source) => source.value !== null && source.weight > 0)
  if (active.length === 0) {
    return { estimate: null, margin: 0, confidence: 'insufficient', sources, gap: null }
  }

  const totalWeight = active.reduce((sum, source) => sum + source.weight, 0)
  const estimate = Math.round(
    active.reduce((sum, source) => sum + (source.value ?? 0) * source.weight, 0) / totalWeight,
  )
  const confidence: LevelConfidence = totalWeight >= 1.8 ? 'solid' : totalWeight >= 1.1 ? 'fair' : 'provisional'
  const margin = Math.round(Math.min(420, Math.max(70, 420 - 130 * totalWeight)))
  const gap = Number.isFinite(input.chesscomRapid) ? estimate - (input.chesscomRapid ?? 0) : null

  return { estimate, margin, confidence, sources, gap }
}
