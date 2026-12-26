// Rejoue les historiques REELS d'exercices dans les deux schedulers.
// Usage : node scripts/replay-fsrs-real.mjs <export-tempo.json>
// Accepte un export de sauvegarde Tempo (champ trainingAttempts) ou un tableau
// brut de TrainingAttempt. Le fichier reste local : aucune donnée n'est envoyée.
import { readFileSync } from 'node:fs'
import { createServer } from 'vite'

const [file] = process.argv.slice(2)
if (!file) {
  console.error('Usage : node scripts/replay-fsrs-real.mjs <export-tempo.json>')
  process.exit(1)
}

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
  logLevel: 'silent',
})

try {
  const { buildSpacedReviewQueue } = await server.ssrLoadModule('/src/analysis/spacedReview.ts')
  const { replayFsrsCard } = await server.ssrLoadModule('/src/analysis/fsrsShadow.ts')

  const parsed = JSON.parse(readFileSync(file, 'utf8'))
  const attempts = Array.isArray(parsed) ? parsed : parsed.trainingAttempts
  if (!Array.isArray(attempts)) {
    console.error('Aucun trainingAttempts trouvé : fournir un export de sauvegarde Tempo ou un tableau d\'attempts.')
    process.exit(1)
  }
  const valid = attempts.filter((item) => item && typeof item.exerciseId === 'string'
    && item.exerciseId.length > 0 && Number.isFinite(item.completedAt)
    && (item.outcome === 'independent' || item.outcome === 'assisted' || item.outcome === 'solution'))
  if (valid.length === 0) {
    console.error('Aucune tentative valide dans le fichier.')
    process.exit(1)
  }

  const byExercise = new Map()
  for (const item of valid) {
    const list = byExercise.get(item.exerciseId) ?? []
    list.push(item)
    byExercise.set(item.exerciseId, list)
  }

  const now = Date.now()
  const DAY = 24 * 60 * 60 * 1000
  const rows = []
  for (const [exerciseId, history] of byExercise) {
    const exercise = [{ exerciseId, theme: history[0].theme ?? '?' }]
    const current = buildSpacedReviewQueue(exercise, history, Number.MAX_SAFE_INTEGER)[0]
    const card = replayFsrsCard(history)
    if (!current || !card) continue
    const fsrsDue = new Date(card.due).getTime()
    rows.push({
      exerciseId,
      theme: history[0].theme ?? '?',
      attempts: history.length,
      currentDue: current.dueAt,
      fsrsDue,
      divergenceDays: (fsrsDue - current.dueAt) / DAY,
      dueNowCurrent: current.dueAt <= now,
      dueNowFsrs: fsrsDue <= now,
    })
  }
  rows.sort((a, b) => Math.abs(b.divergenceDays) - Math.abs(a.divergenceDays))

  const fmt = (ts) => new Date(ts).toISOString().slice(0, 10)
  console.log(`${rows.length} exercices rejoués (${valid.length} tentatives), référence : aujourd'hui\n`)
  console.log('exercice'.padEnd(38), 'theme'.padEnd(14), 'n'.padStart(3), 'actuel'.padStart(12), 'fsrs'.padStart(12), 'divergence'.padStart(11), 'dû maintenant (actuel/fsrs)')
  for (const row of rows) {
    console.log(
      row.exerciseId.slice(0, 37).padEnd(38),
      String(row.theme).slice(0, 13).padEnd(14),
      String(row.attempts).padStart(3),
      fmt(row.currentDue).padStart(12),
      fmt(row.fsrsDue).padStart(12),
      `${row.divergenceDays >= 0 ? '+' : ''}${row.divergenceDays.toFixed(1)} j`.padStart(11),
      `  ${row.dueNowCurrent ? 'oui' : 'non'} / ${row.dueNowFsrs ? 'oui' : 'non'}`,
    )
  }

  const mean = rows.reduce((a, r) => a + r.divergenceDays, 0) / rows.length
  const later = rows.filter((r) => r.divergenceDays > 1).length
  const earlier = rows.filter((r) => r.divergenceDays < -1).length
  console.log(`\nDivergence moyenne : ${mean >= 0 ? '+' : ''}${mean.toFixed(1)} j — FSRS plus loin : ${later}, plus tôt : ${earlier}`)
  console.log(`Révisions dues maintenant — actuel : ${rows.filter((r) => r.dueNowCurrent).length}, FSRS : ${rows.filter((r) => r.dueNowFsrs).length}`)
} finally {
  await server.close()
}
