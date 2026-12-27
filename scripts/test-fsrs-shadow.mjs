import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})

try {
  const { buildSpacedReviewQueue } = await server.ssrLoadModule('/src/analysis/spacedReview.ts')
  const { buildFsrsShadowQueue, replayFsrsCard, outcomeToRating } = await server.ssrLoadModule('/src/analysis/fsrsShadow.ts')
  const { Rating } = await import('ts-fsrs')
  const DAY = 24 * 60 * 60 * 1000
  const now = 40 * DAY
  const exercise = (exerciseId) => ({ exerciseId, theme: 'fork' })
  const attempt = (exerciseId, outcome, completedAt) => ({
    id: exerciseId + '-' + completedAt,
    exerciseId,
    theme: 'fork',
    outcome,
    hintUsed: outcome !== 'independent',
    completedAt,
  })

  assert.equal(outcomeToRating('independent'), Rating.Good)
  assert.equal(outcomeToRating('assisted'), Rating.Hard)
  assert.equal(outcomeToRating('solution'), Rating.Again)

  assert.equal(replayFsrsCard([]), null, 'no history means no FSRS card')
  assert.equal(replayFsrsCard([attempt('x', 'independent', Number.NaN)]), null, 'invalid timestamps are ignored')

  const steady = [
    attempt('steady', 'independent', now - 20 * DAY),
    attempt('steady', 'independent', now - 10 * DAY),
    attempt('steady', 'independent', now - 2 * DAY),
  ]
  const steadyCard = replayFsrsCard(steady)
  assert.ok(steadyCard.reps >= 3, 'FSRS replays every attempt')
  assert.ok(new Date(steadyCard.due).getTime() > now - 2 * DAY, 'FSRS schedules the next review after the last success')
  assert.equal(buildFsrsShadowQueue([exercise('steady')], steady, now).length, 0, 'FSRS does not due a recent success immediately')

  const failed = [attempt('failed', 'solution', now - 11 * 60 * 1000)]
  const failedReviews = buildFsrsShadowQueue([exercise('failed')], failed, now)
  assert.equal(failedReviews.length, 1, 'FSRS brings back a solution-shown exercise quickly')
  assert.ok(failedReviews[0].dueAt - (now - 11 * 60 * 1000) < DAY, 'FSRS Again rating stays in short relearning delays')

  const assisted = [attempt('assisted', 'independent', now - 5 * DAY), attempt('assisted', 'assisted', now - DAY)]
  const assistedCard = replayFsrsCard(assisted)
  const hardDue = new Date(assistedCard.due).getTime()
  assert.ok(hardDue > now - DAY, 'FSRS schedules the Hard review after the assisted attempt')
  const goodCard = replayFsrsCard([
    attempt('assisted', 'independent', now - 5 * DAY),
    attempt('assisted', 'independent', now - DAY),
  ])
  assert.ok(hardDue < new Date(goodCard.due).getTime(), 'FSRS Hard rating means a shorter interval than Good')

  assert.equal(buildFsrsShadowQueue([exercise('fresh')], [], now).length, 0, 'never-attempted exercises are not reviews')
  assert.equal(
    buildFsrsShadowQueue([exercise('steady'), exercise('steady')], steady, now + 400 * DAY).length,
    1,
    'duplicate exercise records are ignored',
  )

  const comparisonExercises = ['due', 'failed', 'streak'].map(exercise)
  const comparisonAttempts = [
    attempt('due', 'independent', now - DAY),
    attempt('failed', 'solution', now - 11 * 60 * 1000),
    attempt('streak', 'independent', now - 3 * DAY),
    attempt('streak', 'independent', now - DAY),
  ]
  const current = buildSpacedReviewQueue(comparisonExercises, comparisonAttempts, now)
  const shadow = buildFsrsShadowQueue(comparisonExercises, comparisonAttempts, now)
  console.log('scheduler shadow comparison (fixed intervals shadow vs FSRS active):')
  for (const item of comparisonExercises) {
    const cur = current.find((entry) => entry.exerciseId === item.exerciseId)
    const fsrsDue = shadow.find((entry) => entry.exerciseId === item.exerciseId)
    console.log(
      `  ${item.exerciseId}: current=${cur ? new Date(cur.dueAt).toISOString() : 'not due'} | fsrs=${fsrsDue ? new Date(fsrsDue.dueAt).toISOString() : 'not due'}`,
    )
  }

  const { buildFsrsReviewQueue } = await server.ssrLoadModule('/src/analysis/spacedReview.ts')
  const activeFailed = buildFsrsReviewQueue([exercise('failed')], failed, now)
  assert.equal(activeFailed.length, 1, 'active FSRS queue brings back a solution-shown exercise')
  assert.equal(activeFailed[0].dueAt, failedReviews[0].dueAt, 'active queue matches the FSRS shadow due date')
  assert.equal(activeFailed[0].lastOutcome, 'solution')
  assert.equal(buildFsrsReviewQueue([exercise('steady')], steady, now).length, 0, 'active FSRS queue does not due a recent success immediately')
  assert.equal(buildFsrsReviewQueue([exercise('fresh')], [], now).length, 0, 'never-attempted exercises are not reviews')
  assert.equal(
    buildFsrsReviewQueue([exercise('steady'), exercise('steady')], steady, now + 400 * DAY).length,
    1,
    'duplicate exercise records are ignored',
  )

  console.log('fsrs shadow: all assertions passed')
} finally {
  await server.close()
}
