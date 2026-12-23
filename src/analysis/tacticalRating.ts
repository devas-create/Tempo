import type { TrainingAttempt, TrainingOutcome } from '../data/trainingProgress'

/** Note de départ : un joueur moyen de club. Elle se corrige vite avec les premiers problèmes. */
export const START_RATING = 1500
/** Un indice ou une erreur compte pour un succès partiel ; la solution affichée, pour un échec. */
const SCORE: Record<TrainingOutcome, number> = { independent: 1, assisted: 0.3, solution: 0 }
const PROVISIONAL_BELOW = 10
const CHANGE_WINDOW = 10
const MIN_ATTEMPTS_FOR_CHANGE = 5
const TREND_THRESHOLD = 20
const MIN_RATING = 400
const MAX_RATING = 3000

export interface RatingPoint {
  date: number
  rating: number
}

export interface ThemeRating {
  theme: string
  rating: number
  attempts: number
  /** Moins de dix problèmes : la note bouge encore beaucoup. */
  provisional: boolean
  history: RatingPoint[]
  /** Écart de note sur les dix derniers problèmes ; null tant qu'il y en a moins de cinq. */
  change: number | null
  trend: 'improving' | 'declining' | 'stable' | 'insufficient'
}

export interface TacticalRatings {
  overall: ThemeRating | null
  themes: ThemeRating[]
}

/** Plus la note est stable (beaucoup de problèmes), moins elle bouge à chaque résultat. */
function kFactor(attempts: number): number {
  return attempts < PROVISIONAL_BELOW ? 40 : attempts < 30 ? 28 : 20
}

function expectedScore(rating: number, puzzleRating: number): number {
  return 1 / (1 + 10 ** ((puzzleRating - rating) / 400))
}

class Chain {
  rating = START_RATING
  attempts = 0
  history: RatingPoint[] = []

  constructor(private theme: string) {}

  add(attempt: TrainingAttempt, puzzleRating: number) {
    if (this.history.length === 0) this.history.push({ date: attempt.completedAt - 1, rating: START_RATING })
    const delta = kFactor(this.attempts) * (SCORE[attempt.outcome] - expectedScore(this.rating, puzzleRating))
    this.rating = Math.min(MAX_RATING, Math.max(MIN_RATING, this.rating + delta))
    this.attempts += 1
    this.history.push({ date: attempt.completedAt, rating: this.rating })
  }

  result(): ThemeRating {
    const last = this.history.length - 1
    const change = this.attempts >= MIN_ATTEMPTS_FOR_CHANGE
      ? this.rating - this.history[Math.max(0, last - CHANGE_WINDOW)].rating
      : null
    return {
      theme: this.theme,
      rating: Math.round(this.rating),
      attempts: this.attempts,
      provisional: this.attempts < PROVISIONAL_BELOW,
      history: this.history,
      change: change === null ? null : Math.round(change),
      trend: change === null ? 'insufficient' : change >= TREND_THRESHOLD ? 'improving' : change <= -TREND_THRESHOLD ? 'declining' : 'stable',
    }
  }
}

/**
 * Niveau tactique estimé, global et par thème, à partir des problèmes dont la difficulté est mesurée (Lichess).
 * Les exercices tirés de tes parties n'ont pas de difficulté connue : ils ne comptent pas ici.
 * La note monte quand tu réussis un problème difficile et baisse quand tu en rates un facile.
 */
export function computeTacticalRatings(attempts: TrainingAttempt[]): TacticalRatings {
  const rated = attempts
    .filter((attempt) => typeof attempt.puzzleRating === 'number' && Number.isFinite(attempt.puzzleRating))
    .sort((a, b) => a.completedAt - b.completedAt)
  const overall = new Chain('overall')
  const byTheme = new Map<string, Chain>()
  for (const attempt of rated) {
    const puzzleRating = attempt.puzzleRating as number
    overall.add(attempt, puzzleRating)
    if (!byTheme.has(attempt.theme)) byTheme.set(attempt.theme, new Chain(attempt.theme))
    byTheme.get(attempt.theme)!.add(attempt, puzzleRating)
  }
  return {
    overall: rated.length > 0 ? overall.result() : null,
    themes: [...byTheme.values()].map((chain) => chain.result()).sort((a, b) => a.rating - b.rating),
  }
}

/** Écart de difficulté Lichess (en points) correspondant à chaque réglage de l'API. */
const DIFFICULTY_OFFSETS = [
  { difficulty: 'easiest', offset: -600 },
  { difficulty: 'easier', offset: -300 },
  { difficulty: 'normal', offset: 0 },
  { difficulty: 'harder', offset: 300 },
  { difficulty: 'hardest', offset: 600 },
] as const

/**
 * Réglage de difficulté demandé à Lichess pour un joueur de cette note.
 * Hypothèse : Lichess calcule la difficulté autour de 1500 pour un visiteur non connecté, d'où l'écart avec START_RATING.
 */
export function difficultyForRating(rating: number): (typeof DIFFICULTY_OFFSETS)[number]['difficulty'] {
  const gap = rating - START_RATING
  return DIFFICULTY_OFFSETS.reduce((best, item) => (Math.abs(item.offset - gap) < Math.abs(best.offset - gap) ? item : best)).difficulty
}
