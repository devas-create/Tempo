// Tests du suivi « tu entraînes ce motif, en rates-tu moins depuis ? ».
import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})

let checks = 0
const equal = (actual, expected, message) => {
  checks += 1
  assert.equal(actual, expected, message)
}

try {
  const followUp = await server.ssrLoadModule('/src/analysis/trainingFollowUp.ts')
  const { buildTrainingFollowUp } = followUp

  // Position de fourchette (comme dans test-tactical) : la meilleure suite c3-d5
  // crée la fourchette ; le coup joué a1-b1 ne la crée pas.
  const fen = '8/4q3/1k6/8/8/2N5/8/K7 w - - 0 1'
  const makeGame = (id, date, playedUci, bestPv = ['c3d5', 'b6a6', 'd5e7'], bestUci = 'c3d5') => ({
    id,
    opponent: 'test',
    color: 'white',
    result: 'loss',
    date,
    url: '',
    timeClass: 'rapid',
    errors: [],
    moves: [{
      ply: 1,
      san: playedUci === 'c3d5' ? 'Nd5' : 'Kb1',
      beforeCp: 500,
      afterCp: -500,
      fen,
      bestUci,
      bestPv,
      playedUci,
    }],
  })
  const makeAttempt = (id, theme, completedAt) => ({
    id,
    exerciseId: 'ex-' + id,
    theme,
    outcome: 'independent',
    hintUsed: false,
    completedAt,
  })

  const before = '2026-01-10'
  const after = '2026-03-01'
  const trainedSince = +new Date('2026-02-01')

  // 1. Le motif est mieux joué après l'entraînement : verdict « improving ».
  const improvingGames = [
    ...Array.from({ length: 6 }, (_, i) => makeGame('before-' + i, before, 'a1b1')),
    ...Array.from({ length: 6 }, (_, i) => makeGame('after-' + i, after, 'c3d5')),
  ]
  const improvingAttempts = Array.from({ length: 5 }, (_, i) => makeAttempt('a' + i, 'fork', trainedSince + i))
  const result = buildTrainingFollowUp(improvingGames, improvingAttempts)
  equal(result.length, 1, 'un seul motif est suivi (fourchette)')
  equal(result[0].theme, 'fork', 'le motif suivi est la fourchette')
  equal(result[0].missedBefore, 6, 'six occasions manquées avant l’entraînement')
  equal(result[0].opportunitiesBefore, 6, 'six occasions observées avant')
  equal(result[0].missedAfter, 0, 'aucune occasion manquée après')
  equal(result[0].opportunitiesAfter, 6, 'six occasions observées après')
  equal(result[0].verdict, 'improving', '100 % → 0 % de manquées : en progrès')

  // 2. Pas assez de tentatives : le motif n'est pas suivi.
  equal(buildTrainingFollowUp(improvingGames, improvingAttempts.slice(0, 4)).length, 0, 'moins de 5 tentatives ne déclenchent aucun suivi')

  // 3. Pas assez d’occasions après : verdict « insufficient », pas de conclusion hâtive.
  const onlyBeforeGames = Array.from({ length: 6 }, (_, i) => makeGame('before-' + i, before, 'a1b1'))
  equal(buildTrainingFollowUp(onlyBeforeGames, improvingAttempts)[0].verdict, 'insufficient', 'sans occasions après l’entraînement, pas de verdict')

  // 4. Taux proches : verdict « stable » (écart sous le seuil de 10 points).
  const stableGames = [
    ...Array.from({ length: 6 }, (_, i) => makeGame('before-' + i, before, i < 3 ? 'a1b1' : 'c3d5')),
    ...Array.from({ length: 6 }, (_, i) => makeGame('after-' + i, after, i < 3 ? 'a1b1' : 'c3d5')),
  ]
  equal(buildTrainingFollowUp(stableGames, improvingAttempts)[0].verdict, 'stable', '50 % manquées avant comme après : stable')

  // 5. Un thème jamais entraîné n'apparaît pas.
  equal(buildTrainingFollowUp(improvingGames, [makeAttempt('z', 'pin', trainedSince)]).length, 0, 'un thème sans tentatives n’est pas suivi')

  // 6. Le thème entraîné mais absent des diagnostics n'est pas suivi non plus.
  const unknownAttempts = Array.from({ length: 6 }, (_, i) => makeAttempt('u' + i, 'defensive-move', trainedSince + i))
  equal(buildTrainingFollowUp(improvingGames, unknownAttempts).length, 0, 'un thème sans détecteur en partie n’est pas suivi')

  console.log(`${checks} assertions passed`)
} finally {
  await server.close()
}
