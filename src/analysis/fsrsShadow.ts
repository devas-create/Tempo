import { createEmptyCard, fsrs, Rating, type Card, type Grade } from 'ts-fsrs'
import type { TrainingAttempt } from '../data/trainingProgress'
import type { ReviewableExercise } from './spacedReview'

/**
 * Shadow FSRS scheduler (ts-fsrs, MIT) used to compare adaptive scheduling with
 * the current fixed-interval queue in spacedReview.ts. It does not replace the
 * current scheduler: the queue shown to the player still comes from
 * buildSpacedReviewQueue until a migration is decided from comparison results.
 */
const scheduler = fsrs({ enable_fuzz: false })

export function outcomeToRating(outcome: TrainingAttempt['outcome']): Grade {
  if (outcome === 'independent') return Rating.Good
  if (outcome === 'assisted') return Rating.Hard
  return Rating.Again
}

function isValidAttempt(item: TrainingAttempt): boolean {
  return typeof item.exerciseId === 'string'
    && item.exerciseId.length > 0
    && Number.isFinite(item.completedAt)
    && (item.outcome === 'independent' || item.outcome === 'assisted' || item.outcome === 'solution')
}

/** Rebuilds the FSRS card of one exercise by replaying its valid attempt history. */
export function replayFsrsCard(attempts: TrainingAttempt[]): Card | null {
  const ordered = attempts.filter(isValidAttempt).slice().sort((a, b) => a.completedAt - b.completedAt)
  if (ordered.length === 0) return null
  let card = createEmptyCard(ordered[0].completedAt)
  for (const attempt of ordered) {
    card = scheduler.next(card, attempt.completedAt, outcomeToRating(attempt.outcome)).card
  }
  return card
}

export interface FsrsShadowReview {
  exerciseId: string
  theme: string
  dueAt: number
  repetitions: number
  lapses: number
  stability: number
  difficulty: number
}

/**
 * FSRS point of view on due reviews, computed from the same append-only history
 * as the current queue. Only exercises whose FSRS due date has passed are returned.
 */
export function buildFsrsShadowQueue(
  exercises: ReviewableExercise[],
  attempts: TrainingAttempt[],
  now = Date.now(),
): FsrsShadowReview[] {
  const byExercise = new Map<string, TrainingAttempt[]>()
  for (const attempt of attempts) {
    if (!isValidAttempt(attempt)) continue
    const list = byExercise.get(attempt.exerciseId)
    if (list) list.push(attempt)
    else byExercise.set(attempt.exerciseId, [attempt])
  }

  const seen = new Set<string>()
  const due: FsrsShadowReview[] = []
  for (const exercise of exercises) {
    if (!exercise.exerciseId || seen.has(exercise.exerciseId)) continue
    seen.add(exercise.exerciseId)
    const history = byExercise.get(exercise.exerciseId)
    if (!history) continue
    const card = replayFsrsCard(history)
    if (!card) continue
    const dueAt = new Date(card.due).getTime()
    if (Number.isFinite(dueAt) && dueAt <= now) {
      due.push({
        exerciseId: exercise.exerciseId,
        theme: exercise.theme,
        dueAt,
        repetitions: card.reps,
        lapses: card.lapses,
        stability: card.stability,
        difficulty: card.difficulty,
      })
    }
  }

  return due.sort((a, b) => a.dueAt - b.dueAt || a.exerciseId.localeCompare(b.exerciseId))
}
