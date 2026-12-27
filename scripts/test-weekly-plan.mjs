import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})

try {
  const { buildWeeklyPlan, ESTIMATED_SECONDS_PER_REVIEW, REVIEWS_PER_SESSION } = await server.ssrLoadModule('/src/analysis/weeklyPlan.ts')
  const { buildSpacedReviewQueue, buildFsrsReviewQueue } = await server.ssrLoadModule('/src/analysis/spacedReview.ts')
  const DAY = 24 * 60 * 60 * 1000
  const now = 100 * DAY
  let counter = 0
  const attempt = (exerciseId, theme, outcome, completedAt, durationMs) => ({
    id: `a-${counter++}`,
    exerciseId,
    theme,
    outcome,
    hintUsed: outcome !== 'independent',
    completedAt,
    ...(durationMs === undefined ? {} : { durationMs }),
  })
  const exercise = (exerciseId, theme) => ({ exerciseId, theme })

  const exercises = [
    exercise('a', 'fork'),
    exercise('b', 'pin'),
    exercise('c', 'opening'),
    exercise('d', 'endgame'),
  ]
  const attempts = [
    attempt('a', 'fork', 'independent', now - DAY),
    attempt('b', 'pin', 'independent', now - 10 * DAY),
    attempt('c', 'opening', 'independent', now - 10 * DAY),
    attempt('c', 'opening', 'independent', now - 5 * DAY),
    attempt('c', 'opening', 'independent', now - DAY),
    attempt('d', 'endgame', 'independent', now - 20 * DAY),
    attempt('d', 'endgame', 'independent', now - 15 * DAY),
    attempt('d', 'endgame', 'independent', now - 10 * DAY),
    attempt('d', 'endgame', 'independent', now - DAY),
  ]

  const plain = buildWeeklyPlan({ exercises, attempts, themes: ['fork', 'pin', 'opening', 'endgame'], recommendations: [], now, queue: buildSpacedReviewQueue })
  assert.equal(plain.dueThisWeek, 3, 'three exercises come due within seven days, the long-interval one stays out')
  assert.equal(plain.sessionsPerWeek, Math.ceil(3 / REVIEWS_PER_SESSION))
  assert.equal(plain.measured, false, 'no chronometered duration means estimated time')
  assert.equal(plain.minutesPerWeek, Math.round((3 * ESTIMATED_SECONDS_PER_REVIEW) / 60), 'estimated minutes use the documented constant')

  const measuredAttempts = attempts.map((item) => ({ ...item, durationMs: 60_000 }))
  const measured = buildWeeklyPlan({ exercises, attempts: measuredAttempts, themes: ['fork', 'pin', 'opening', 'endgame'], recommendations: [], now, queue: buildSpacedReviewQueue })
  assert.equal(measured.measured, true, 'chronometered durations switch the plan to measured time')
  assert.equal(measured.minutesPerWeek, 3, 'three reviews at one measured minute each')

  const oldDurations = attempts.map((item) => ({ ...item, durationMs: 60_000, completedAt: item.completedAt - 60 * DAY }))
  const stale = buildWeeklyPlan({ exercises, attempts: oldDurations, themes: ['fork'], recommendations: [], now, queue: buildSpacedReviewQueue })
  assert.equal(stale.measured, false, 'durations older than thirty days do not count as measured')

  const bucketAttempts = [
    attempt('f', 'fork', 'independent', now - DAY, 60_000),
    attempt('g', 'opening', 'independent', now - DAY, 60_000),
    ...Array.from({ length: 10 }, (_, index) => attempt('other', 'opening', 'independent', now - 40 * DAY + index * DAY, 60_000)),
    ...Array.from({ length: 10 }, (_, index) => attempt('other', 'opening', 'assisted', now - 10 * DAY + index * DAY, 60_000)),
  ]
  const bucketed = buildWeeklyPlan({
    exercises: [exercise('f', 'fork'), exercise('g', 'opening')],
    attempts: bucketAttempts,
    themes: ['fork', 'opening'],
    recommendations: [{ themeId: 'fork', confidence: 'recurring' }],
    now,
    queue: buildSpacedReviewQueue,
  })
  assert.equal(bucketed.dueThisWeek, 2)
  assert.equal(bucketed.buckets.correction, 1, 'a recurring weakness is correction time')
  assert.equal(bucketed.buckets.consolidation, 1, 'a declining theme with enough evidence is consolidation time')
  assert.equal(bucketed.buckets.entretien, 0)
  assert.equal(bucketed.minutesPerWeek, 2)

  const empty = buildWeeklyPlan({ exercises: [], attempts: [], themes: [], recommendations: [], now, queue: buildSpacedReviewQueue })
  assert.equal(empty.dueThisWeek, 0)
  assert.equal(empty.sessionsPerWeek, 0)
  assert.equal(empty.minutesPerWeek, 0)

  const activePlan = buildWeeklyPlan({ exercises, attempts, themes: ['fork', 'pin', 'opening', 'endgame'], recommendations: [], now })
  const expectedDue = buildFsrsReviewQueue(exercises, attempts, now + 7 * DAY).length
  assert.equal(activePlan.dueThisWeek, expectedDue, 'weekly plan follows the active FSRS scheduler by default')

  console.log('weekly plan: all assertions passed')
} finally {
  await server.close()
}
