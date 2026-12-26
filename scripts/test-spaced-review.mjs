import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})

try {
  const { buildSpacedReviewQueue, exerciseReviewId, sortExercisesByDueReview } = await server.ssrLoadModule('/src/analysis/spacedReview.ts')
  const DAY = 24 * 60 * 60 * 1000
  const now = 10 * DAY
  const exercise = (exerciseId) => ({ exerciseId, theme: 'fork' })
  const attempt = (exerciseId, outcome, completedAt) => ({
    id: exerciseId + '-' + completedAt,
    exerciseId,
    theme: 'fork',
    outcome,
    hintUsed: outcome !== 'independent',
    completedAt,
  })

  const exercises = [exercise('fresh'), exercise('due'), exercise('failed'), exercise('future')]
  const attempts = [
    attempt('due', 'independent', now - DAY),
    attempt('failed', 'solution', now - 11 * 60 * 1000),
    attempt('future', 'independent', now - DAY + 1),
  ]
  const due = buildSpacedReviewQueue(exercises, attempts, now)
  assert.deepEqual(due.map((item) => item.exerciseId), ['failed', 'due'])
  assert.equal(due[0].intervalDays, 0, 'solution shown → retry after 10 minutes')
  assert.equal(due[1].intervalDays, 1, 'first independent success → 1 day')

  const streak = [
    attempt('streak', 'independent', now - 3 * DAY),
    attempt('streak', 'independent', now - DAY),
  ]
  const next = buildSpacedReviewQueue([exercise('streak')], streak, now)
  assert.equal(next.length, 0, 'second independent success waits 3 days')
  assert.equal(buildSpacedReviewQueue([exercise('streak')], streak, now + 2 * DAY - 1).length, 0)
  assert.equal(buildSpacedReviewQueue([exercise('streak')], streak, now + 3 * DAY).length, 1)

  const reset = [
    attempt('reset', 'independent', now - 5 * DAY),
    attempt('reset', 'independent', now - 4 * DAY),
    attempt('reset', 'assisted', now - DAY + 1),
  ]
  assert.equal(buildSpacedReviewQueue([exercise('reset')], reset, now).length, 0, 'assisted attempt resets streak and schedules one day')
  assert.equal(buildSpacedReviewQueue([exercise('reset')], reset, now + 1).length, 1)

  assert.equal(buildSpacedReviewQueue([exercise('fresh')], [], now).length, 0, 'never-attempted exercises are not reviews')
  assert.equal(buildSpacedReviewQueue([exercise('due'), exercise('due')], attempts, now).length, 1, 'duplicate exercise records are ignored')
  assert.equal(buildSpacedReviewQueue([exercise('due')], [attempt('due', 'independent', Number.NaN)], now).length, 0, 'invalid timestamps are ignored')

  assert.equal(exerciseReviewId('fen-position', 'e2e4'), 'fen-position|e2e4', 'exercise identity keeps its historical storage format')
  assert.equal(exerciseReviewId('fen-position', 'e2e4'), exerciseReviewId('fen-position', 'e2e4'), 'same position and solution remain stable across sessions')
  const ranked = sortExercisesByDueReview(
    [{ fen: 'later', bestUci: 'a1a2' }, { fen: 'earlier', bestUci: 'b1b2' }],
    [
      { exerciseId: 'earlier|b1b2', theme: 'fork', dueAt: now - 5 * DAY, intervalDays: 1, repetitions: 1, lastOutcome: 'independent' },
      { exerciseId: 'later|a1a2', theme: 'pin', dueAt: now - DAY, intervalDays: 1, repetitions: 1, lastOutcome: 'independent' },
    ],
  )
  assert.deepEqual(ranked.map((item) => item.fen), ['earlier', 'later'], 'review session follows oldest-due-first scheduler order')

  console.log('spaced review: all assertions passed')
} finally {
  await server.close()
}
