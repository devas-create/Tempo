import type { TrainingAttempt } from '../data/trainingProgress'
import { replayFsrsCard } from './fsrsShadow'

export interface ReviewableExercise {
  exerciseId: string
  theme: string
}

export function exerciseReviewId(fen: string, bestUci: string): string {
  // Preserve the existing key format so historical TrainingAttempt records remain valid.
  return `${fen}|${bestUci}`
}

export interface DueReview {
  exerciseId: string
  theme: string
  dueAt: number
  intervalDays: number
  repetitions: number
  lastOutcome: TrainingAttempt['outcome']
}

const DAY = 24 * 60 * 60 * 1000
const SOLUTION_DELAY = 10 * 60 * 1000
const SUCCESS_INTERVALS = [1, 3, 7, 14, 30, 60]

/**
 * Returns only personal exercises whose next review is due.
 *
 * The schedule is derived from the existing append-only TrainingAttempt history,
 * so no second persistence store or migration is needed:
 * - shown solution: retry after 10 minutes;
 * - assisted attempt: retry after 1 day;
 * - independent success: 1, 3, 7, 14, 30, then 60 days.
 *
 * A non-independent result resets the independent-success streak. Invalid and
 * duplicate exercise records are ignored; old attempts remain fully compatible.
 */
export function buildSpacedReviewQueue(
  exercises: ReviewableExercise[],
  attempts: TrainingAttempt[],
  now = Date.now(),
): DueReview[] {
  const validAttempts = attempts
    .filter((item) => typeof item.exerciseId === 'string'
      && item.exerciseId.length > 0
      && Number.isFinite(item.completedAt)
      && (item.outcome === 'independent' || item.outcome === 'assisted' || item.outcome === 'solution'))
    .slice()
    .sort((a, b) => a.completedAt - b.completedAt)

  const history = new Map<string, { last: TrainingAttempt; repetitions: number }>()
  for (const attempt of validAttempts) {
    const previous = history.get(attempt.exerciseId)
    const repetitions = attempt.outcome === 'independent'
      ? (previous?.repetitions ?? 0) + 1
      : 0
    history.set(attempt.exerciseId, { last: attempt, repetitions })
  }

  const seen = new Set<string>()
  const due: DueReview[] = []
  for (const exercise of exercises) {
    if (!exercise.exerciseId || seen.has(exercise.exerciseId)) continue
    seen.add(exercise.exerciseId)
    const record = history.get(exercise.exerciseId)
    if (!record) continue

    const { last, repetitions } = record
    const intervalDays = last.outcome === 'solution'
      ? 0
      : last.outcome === 'assisted'
        ? 1
        : SUCCESS_INTERVALS[Math.min(Math.max(repetitions - 1, 0), SUCCESS_INTERVALS.length - 1)]
    const dueAt = last.completedAt + (last.outcome === 'solution' ? SOLUTION_DELAY : intervalDays * DAY)
    if (dueAt <= now) {
      due.push({
        exerciseId: exercise.exerciseId,
        theme: exercise.theme,
        dueAt,
        intervalDays,
        repetitions,
        lastOutcome: last.outcome,
      })
    }
  }

  return due.sort((a, b) => a.dueAt - b.dueAt || a.exerciseId.localeCompare(b.exerciseId))
}

/** Orders any exercise collection by its scheduled due-review priority. */
export function sortByDueReview<T>(
  exercises: T[],
  getExerciseId: (exercise: T) => string,
  dueReviews: DueReview[],
): T[] {
  const rank = new Map(dueReviews.map((review, index) => [review.exerciseId, index]))
  return exercises.slice().sort((a, b) => {
    const aRank = rank.get(getExerciseId(a)) ?? Number.MAX_SAFE_INTEGER
    const bRank = rank.get(getExerciseId(b)) ?? Number.MAX_SAFE_INTEGER
    return aRank - bRank
  })
}

/** Sorts personal positions by due date while leaving unscheduled exercises afterwards. */
export function sortExercisesByDueReview<T extends { fen: string; bestUci: string }>(
  exercises: T[],
  dueReviews: DueReview[],
): T[] {
  return sortByDueReview(exercises, (exercise) => exerciseReviewId(exercise.fen, exercise.bestUci), dueReviews)
}

function isValidFsrsAttempt(item: TrainingAttempt): boolean {
  return typeof item.exerciseId === 'string'
    && item.exerciseId.length > 0
    && Number.isFinite(item.completedAt)
    && (item.outcome === 'independent' || item.outcome === 'assisted' || item.outcome === 'solution')
}

/**
 * Active spaced-repetition scheduler: FSRS (ts-fsrs) drives the due dates by
 * replaying each exercise's append-only attempt history into a card. The
 * previous fixed-interval scheduler remains available as buildSpacedReviewQueue
 * for shadow comparison. No data migration: cards are rebuilt from history.
 */
export function buildFsrsReviewQueue(
  exercises: ReviewableExercise[],
  attempts: TrainingAttempt[],
  now = Date.now(),
): DueReview[] {
  const byExercise = new Map<string, TrainingAttempt[]>()
  for (const attempt of attempts) {
    if (!isValidFsrsAttempt(attempt)) continue
    const list = byExercise.get(attempt.exerciseId)
    if (list) list.push(attempt)
    else byExercise.set(attempt.exerciseId, [attempt])
  }
  for (const list of byExercise.values()) list.sort((a, b) => a.completedAt - b.completedAt)

  const seen = new Set<string>()
  const due: DueReview[] = []
  for (const exercise of exercises) {
    if (!exercise.exerciseId || seen.has(exercise.exerciseId)) continue
    seen.add(exercise.exerciseId)
    const history = byExercise.get(exercise.exerciseId)
    if (!history || history.length === 0) continue
    const card = replayFsrsCard(history)
    if (!card) continue
    const dueAt = new Date(card.due).getTime()
    if (!Number.isFinite(dueAt)) continue
    if (dueAt <= now) {
      const last = history[history.length - 1]
      due.push({
        exerciseId: exercise.exerciseId,
        theme: exercise.theme,
        dueAt,
        intervalDays: Math.max(0, Math.round((dueAt - last.completedAt) / DAY)),
        repetitions: card.reps,
        lastOutcome: last.outcome,
      })
    }
  }

  return due.sort((a, b) => a.dueAt - b.dueAt || a.exerciseId.localeCompare(b.exerciseId))
}
