import { buildFsrsReviewQueue, type DueReview, type ReviewableExercise } from './spacedReview'
import { rankTrainingThemes } from './trainingPlan'
import type { TrainingRecommendation } from './trainingRecommendations'
import { summarizeTrainingProgress, type TrainingAttempt } from '../data/trainingProgress'

/**
 * Plan de travail hebdomadaire mesuré, pas basé sur des séries arbitraires :
 * la charge vient des révisions qui seront dues dans les sept jours, et le
 * temps vient des durées réellement chronométrées des tentatives. Sans durée
 * mesurée, une estimation explicite est utilisée et signalée comme telle.
 */
export const WEEKLY_PLAN_DAYS = 7
export const REVIEWS_PER_SESSION = 10
export const ESTIMATED_SECONDS_PER_REVIEW = 45
const MEASURED_WINDOW_MS = 30 * 24 * 60 * 60 * 1000

export type WeeklyBucket = 'correction' | 'consolidation' | 'entretien'

export interface WeeklyPlan {
  dueThisWeek: number
  sessionsPerWeek: number
  minutesPerWeek: number
  /** true si le temps repose sur des durées chronométrées, false si estimé. */
  measured: boolean
  buckets: Record<WeeklyBucket, number>
}

function bucketOfTier(tier: number): WeeklyBucket {
  if (tier <= 1) return 'correction'
  if (tier <= 3) return 'consolidation'
  return 'entretien'
}

export function buildWeeklyPlan(params: {
  exercises: ReviewableExercise[]
  attempts: TrainingAttempt[]
  themes: string[]
  recommendations: TrainingRecommendation[]
  now?: number
  /** Scheduler for the weekly due window. Defaults to the active FSRS scheduler. */
  queue?: (exercises: ReviewableExercise[], attempts: TrainingAttempt[], now?: number) => DueReview[]
}): WeeklyPlan {
  const now = params.now ?? Date.now()
  const queue = params.queue ?? buildFsrsReviewQueue
  const weekQueue = queue(params.exercises, params.attempts, now + WEEKLY_PLAN_DAYS * 24 * 60 * 60 * 1000)

  const recentDurations = params.attempts
    .filter((item) => item.durationMs !== undefined && item.completedAt >= now - MEASURED_WINDOW_MS)
    .map((item) => item.durationMs as number)
  const measured = recentDurations.length > 0
  const averageSeconds = measured
    ? recentDurations.reduce((total, value) => total + value, 0) / recentDurations.length / 1000
    : ESTIMATED_SECONDS_PER_REVIEW

  const priorities = rankTrainingThemes(params.themes, params.recommendations, summarizeTrainingProgress(params.attempts))
  const tierByTheme = new Map(priorities.map((item) => [item.theme, item.tier]))

  const buckets: Record<WeeklyBucket, number> = { correction: 0, consolidation: 0, entretien: 0 }
  for (const review of weekQueue) {
    const tier = tierByTheme.get(review.theme) ?? 3
    buckets[bucketOfTier(tier)] += averageSeconds / 60
  }

  return {
    dueThisWeek: weekQueue.length,
    sessionsPerWeek: Math.ceil(weekQueue.length / REVIEWS_PER_SESSION),
    minutesPerWeek: Math.round(buckets.correction + buckets.consolidation + buckets.entretien),
    measured,
    buckets: {
      correction: Math.round(buckets.correction),
      consolidation: Math.round(buckets.consolidation),
      entretien: Math.round(buckets.entretien),
    },
  }
}
