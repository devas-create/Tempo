// Compares the current fixed-interval scheduler with the FSRS shadow scheduler.
// Run manually: node scripts/analyze-fsrs-comparison.mjs
// Part A replays identical attempt histories through both schedulers and measures
// the divergence of the next due date. Part B runs closed-loop simulations per
// player profile and compares review workload over 90 days.
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})

const DAY = 24 * 60 * 60 * 1000
const START = 100 * DAY
const HORIZON = 90 * DAY
const SUCCESS_INTERVALS = [1, 3, 7, 14, 30, 60]

function mulberry32(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

try {
  const { buildSpacedReviewQueue } = await server.ssrLoadModule('/src/analysis/spacedReview.ts')
  const { replayFsrsCard } = await server.ssrLoadModule('/src/analysis/fsrsShadow.ts')
  const { createEmptyCard, fsrs, Rating } = await import('ts-fsrs')
  const scheduler = fsrs({ enable_fuzz: false })

  const attempt = (outcome, completedAt) => ({
    id: `${outcome}-${completedAt}`,
    exerciseId: 'ex',
    theme: 'fork',
    outcome,
    hintUsed: outcome !== 'independent',
    completedAt,
  })
  const exercise = [{ exerciseId: 'ex', theme: 'fork' }]

  console.log('A) Identical histories — next due date divergence (FSRS active minus fixed shadow, in days)\n')
  const histories = {
    '1 réussite indépendante': [attempt('independent', START)],
    '3 réussites (5 j d écart)': [0, 1, 2].map((i) => attempt('independent', START + i * 5 * DAY)),
    '2 réussites puis aidé': [attempt('independent', START), attempt('independent', START + 2 * DAY), attempt('assisted', START + 4 * DAY)],
    'solution affichée': [attempt('solution', START)],
    '5 réussites puis solution': [...[0, 1, 2, 3, 4].map((i) => attempt('independent', START + i * 3 * DAY)), attempt('solution', START + 15 * DAY)],
  }
  for (const [label, attempts] of Object.entries(histories)) {
    const current = buildSpacedReviewQueue(exercise, attempts, Number.MAX_SAFE_INTEGER)[0]
    const card = replayFsrsCard(attempts)
    const fsrsDue = new Date(card.due).getTime()
    const divergence = (fsrsDue - current.dueAt) / DAY
    console.log(`  ${label.padEnd(32)} current=${new Date(current.dueAt).toISOString().slice(0, 10)} fsrs=${new Date(fsrsDue).toISOString().slice(0, 10)} divergence=${divergence >= 0 ? '+' : ''}${divergence.toFixed(2)} j`)
  }

  const profiles = {
    regular: { base: 0.8 },
    struggling: { base: 0.4 },
    improving: { base: 0.5, rise: true },
  }
  function sampleOutcome(rand, profile, t) {
    const p = profile.rise ? Math.min(0.9, profile.base + 0.4 * (t - START) / HORIZON) : profile.base
    const r = rand()
    if (r < p) return 'independent'
    if (r < p + (1 - p) * 0.6) return 'assisted'
    return 'solution'
  }

  function simulateCurrent(rand, profile) {
    let reps = 0
    let lastOutcome = null
    let lastAt = START
    const times = []
    while (times.length < 500) {
      let due = START
      if (lastOutcome === 'solution') due = lastAt + 10 * 60 * 1000
      else if (lastOutcome === 'assisted') due = lastAt + DAY
      else if (lastOutcome === 'independent') due = lastAt + SUCCESS_INTERVALS[Math.min(Math.max(reps - 1, 0), SUCCESS_INTERVALS.length - 1)] * DAY
      if (due > START + HORIZON) break
      const outcome = sampleOutcome(rand, profile, due)
      times.push(due)
      reps = outcome === 'independent' ? reps + 1 : 0
      lastOutcome = outcome
      lastAt = due
    }
    return times
  }

  function simulateFsrs(rand, profile, assistedRating) {
    let card = createEmptyCard(START)
    const times = []
    while (times.length < 500) {
      const due = new Date(card.due).getTime()
      if (due > START + HORIZON) break
      const outcome = sampleOutcome(rand, profile, due)
      times.push(due)
      const rating = outcome === 'independent' ? Rating.Good : outcome === 'assisted' ? assistedRating : Rating.Again
      card = scheduler.next(card, due, rating).card
    }
    return times
  }

  function metrics(times) {
    const gaps = times.slice(1).map((t, i) => (t - times[i]) / DAY)
    const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length
    return { count: times.length, meanGap: mean, maxGap: Math.max(...gaps) }
  }

  console.log('\nB) Closed-loop simulation — 5 exercises per profile, 90 days\n')
  console.log('  profile      scheduler  reviews  gap moyen (j)  gap max (j)')
  for (const [name, profile] of Object.entries(profiles)) {
    const variants = [
      ['fixed', (rand, p) => simulateCurrent(rand, p)],
      ['fsrs hard', (rand, p) => simulateFsrs(rand, p, Rating.Hard)],
      ['fsrs again', (rand, p) => simulateFsrs(rand, p, Rating.Again)],
    ]
    for (const [label, simulate] of variants) {
      const runs = [11, 22, 33, 44, 55].map((seed) => metrics(simulate(mulberry32(seed), profile)))
      const avg = (key) => runs.reduce((a, r) => a + r[key], 0) / runs.length
      console.log(`  ${name.padEnd(12)} ${label.padEnd(11)}  ${avg('count').toFixed(1).padStart(6)}  ${avg('meanGap').toFixed(2).padStart(12)}  ${avg('maxGap').toFixed(1).padStart(10)}`)
    }
  }
} finally {
  await server.close()
}
