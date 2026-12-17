import assert from 'node:assert/strict'
import { createServer } from 'vite'

const localValues = new Map()
let failNextWriteFor = null
const localStorageMock = {
  getItem(key) {
    return localValues.has(key) ? localValues.get(key) : null
  },
  setItem(key, value) {
    if (failNextWriteFor === key) {
      failNextWriteFor = null
      throw new Error('Simulated local storage write failure')
    }
    localValues.set(key, String(value))
  },
  removeItem(key) {
    localValues.delete(key)
  },
}
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: localStorageMock,
})
if (!('navigator' in globalThis)) {
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { language: 'fr-FR' },
  })
}

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
})

let checks = 0
const check = (condition, message) => {
  checks += 1
  assert.ok(condition, message)
}
const equal = (actual, expected, message) => {
  checks += 1
  assert.equal(actual, expected, message)
}

try {
  const { buildPlayerProfile } = await server.ssrLoadModule('/src/analysis/playerProfile.ts')
  const gamesModule = await server.ssrLoadModule('/src/data/games.ts')
  const training = await server.ssrLoadModule('/src/data/trainingProgress.ts')
  const backup = await server.ssrLoadModule('/src/data/backup.ts')
  const storage = await server.ssrLoadModule('/src/data/storage.ts')
  const settings = await server.ssrLoadModule('/src/settings.ts')

  const openingFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
  const endgameFen = '4k3/8/8/8/8/8/4R3/4K3 w - - 0 1'

  function profileGames(previousCp, recentCp, movesPerGame = 2) {
    const games = []
    const makeGame = (index, beforeCp) => ({
      id: 'profile-' + index,
      opponent: 'test',
      color: 'white',
      result: 'draw',
      date: new Date(Date.UTC(2026, 0, index + 1)).toISOString(),
      url: '',
      timeClass: 'rapid',
      errors: [],
      moves: Array.from({ length: movesPerGame }, (_, moveIndex) => ({
        ply: moveIndex + 1,
        san: 'Ke2',
        beforeCp,
        afterCp: 0,
        fen: endgameFen,
      })),
    })
    for (let i = 0; i < 10; i++) games.push(makeGame(i, previousCp))
    for (let i = 10; i < 20; i++) games.push(makeGame(i, recentCp))
    // L'ordre d'entrée ne doit pas modifier les fenêtres chronologiques.
    return games.reverse()
  }

  const profileStatus = (previousCp, recentCp, movesPerGame = 2) => {
    const profile = buildPlayerProfile(profileGames(previousCp, recentCp, movesPerGame))
    return {
      profile,
      skill: profile.skills.find((item) => item.key === 'endgame'),
    }
  }

  // Profil : les neuf états possibles et les seuils d'échantillon.
  const strength = profileStatus(50, 50)
  equal(strength.skill.status, 'strength', 'une compétence forte et stable doit être classée comme force')
  equal(strength.skill.recentPositions, 20, 'la fenêtre récente doit compter ses positions')
  equal(strength.skill.previousPositions, 20, 'la fenêtre précédente doit compter ses positions')

  const strengthImproving = profileStatus(50, 0)
  equal(strengthImproving.skill.status, 'strength-improving', 'une force en progression doit être identifiée')
  check(strengthImproving.profile.trainingFocus.some((item) => item.key === 'endgame' && item.kind === 'maintain'), 'une force en progression doit être entretenue')

  const strengthDeclining = profileStatus(0, 50)
  equal(strengthDeclining.skill.status, 'strength-declining', 'une force en recul doit être identifiée')
  check(strengthDeclining.profile.trainingFocus.some((item) => item.key === 'endgame' && item.kind === 'consolidate'), 'une force en recul doit être consolidée')

  const persistentWeakness = profileStatus(200, 200)
  equal(persistentWeakness.skill.status, 'persistent-weakness', 'une faiblesse persistante doit être identifiée')
  check(persistentWeakness.profile.trainingFocus.some((item) => item.key === 'endgame' && item.kind === 'target'), 'une faiblesse persistante doit devenir une cible')

  const improvingWeakness = profileStatus(250, 200)
  equal(improvingWeakness.skill.status, 'weakness-improving', 'une faiblesse en amélioration doit être distinguée')
  check(improvingWeakness.profile.trainingFocus.some((item) => item.key === 'endgame' && item.kind === 'consolidate'), 'une faiblesse en amélioration doit être consolidée')

  const declining = profileStatus(50, 100)
  equal(declining.skill.status, 'declining', 'une compétence intermédiaire en recul doit être identifiée')

  const progressing = profileStatus(150, 100)
  equal(progressing.skill.status, 'progressing', 'une compétence intermédiaire en progression doit être identifiée')

  const stable = profileStatus(100, 100)
  equal(stable.skill.status, 'stable', 'une compétence intermédiaire stable doit être identifiée')

  const insufficient = profileStatus(200, 200, 1)
  equal(insufficient.skill.status, 'insufficient', 'moins de vingt positions par fenêtre doivent rester insuffisantes')
  equal(insufficient.skill.recentPositions, 10, 'le volume insuffisant doit être explicite')

  const sortedProfile = buildPlayerProfile([
    ...profileGames(200, 0),
    {
      id: 'invalid-date',
      opponent: 'test',
      color: 'white',
      result: 'draw',
      date: 'not-a-date',
      url: '',
      timeClass: 'rapid',
      errors: [],
      moves: [],
    },
  ])
  equal(sortedProfile.analyzedGames, 20, 'les parties sans date exploitable doivent être exclues du profil')
  equal(sortedProfile.recentGames, 10, 'la fenêtre récente doit contenir au plus dix parties')
  equal(sortedProfile.previousGames, 10, 'la fenêtre précédente doit contenir au plus dix parties')
  check(!sortedProfile.skills.some((item) => item.key === 'consistency'), 'la stabilité des pertes ne doit pas être présentée comme une compétence')
  equal(sortedProfile.skills.find((item) => item.key === 'tactics').status, 'insufficient', 'la tactique sans observations dédiées doit rester insuffisante')

  // Progression des exercices : fenêtres, taux, tendances et filtrage des données invalides.
  const makeAttempt = (id, completedAt, outcome, theme = 'fork', hintUsed = false) => ({
    id,
    exerciseId: 'exercise-' + id,
    theme,
    outcome,
    hintUsed,
    completedAt,
  })
  const attempts = [
    makeAttempt('old-1', 1, 'independent'),
    makeAttempt('old-2', 2, 'independent'),
    makeAttempt('old-3', 3, 'assisted', 'fork', true),
    makeAttempt('old-4', 4, 'assisted'),
    makeAttempt('old-5', 5, 'solution'),
    makeAttempt('new-1', 6, 'independent'),
    makeAttempt('new-2', 7, 'independent'),
    makeAttempt('new-3', 8, 'independent', 'fork', true),
    makeAttempt('new-4', 9, 'assisted'),
    makeAttempt('new-5', 10, 'solution'),
    makeAttempt('other-1', 11, 'independent', 'pin'),
  ]
  const progress = training.summarizeTrainingProgress(attempts)
  const forkProgress = progress.find((item) => item.theme === 'fork')
  equal(forkProgress.attempts, 10, 'les tentatives doivent être regroupées par thème')
  equal(forkProgress.recentIndependentRate, 0.6, 'le taux récent doit refléter les réussites autonomes')
  equal(forkProgress.previousIndependentRate, 0.4, 'le taux précédent doit refléter les réussites autonomes')
  equal(forkProgress.trend, 'improving', 'une progression autonome nette doit être identifiée')
  equal(forkProgress.hintsUsed, 2, 'les indices utilisés doivent être comptabilisés')
  equal(progress.find((item) => item.theme === 'pin').trend, 'insufficient', 'un thème avec trop peu de tentatives ne doit pas avoir de tendance')

  storage.setItem(training.TRAINING_KEY, [attempts[0], { ...attempts[1], outcome: 'invalid' }, null])
  equal(training.loadTrainingAttempts().length, 1, 'les tentatives locales invalides doivent être filtrées')
  const beforeRecord = training.loadTrainingAttempts().length
  training.recordTrainingAttempt({ exerciseId: 'recorded', theme: 'fork', outcome: 'independent', hintUsed: false })
  equal(training.loadTrainingAttempts().length, beforeRecord + 1, 'une tentative terminée doit être conservée localement')

  // Sauvegarde : export, restauration, validation et rollback en cas d'échec d'écriture.
  const oldGame = {
    id: 'old-game',
    opponent: 'old-opponent',
    color: 'white',
    result: 'win',
    date: '2026-01-01',
    url: '',
    timeClass: 'rapid',
    errors: [],
    moves: [],
  }
  const newGame = {
    id: 'new-game',
    opponent: 'new-opponent',
    color: 'black',
    result: 'draw',
    date: '2026-02-01',
    url: '',
    timeClass: 'rapid',
    errors: [],
    moves: [],
  }
  const oldAttempt = makeAttempt('old-attempt', 100, 'assisted')
  const newAttempt = makeAttempt('new-attempt', 200, 'independent')
  const oldSettings = { lang: 'fr', theme: 'light', tone: 'kind', target: 1400, pseudo: 'ancien', board: 'tempo' }
  const newSettings = { lang: 'en', theme: 'dark', tone: 'direct', target: 1800, pseudo: 'nouveau', board: 'classic' }

  storage.setItem(gamesModule.GAMES_KEY, [oldGame])
  storage.setItem(training.TRAINING_KEY, [oldAttempt])
  settings.saveSettings(oldSettings)

  const validBackup = {
    format: 'tempo-local-backup',
    version: 1,
    exportedAt: '2026-12-17T00:00:00.000Z',
    games: [newGame],
    trainingAttempts: [newAttempt],
    settings: newSettings,
  }
  await backup.restoreBackup(validBackup)
  equal(gamesModule.loadGames()[0].id, 'new-game', 'la restauration doit remplacer les parties locales')
  equal(training.loadTrainingAttempts()[0].id, 'new-attempt', 'la restauration doit remplacer les tentatives locales')
  equal(settings.loadSettings().pseudo, 'nouveau', 'la restauration doit appliquer les réglages')

  const exported = backup.createBackup()
  equal(exported.format, 'tempo-local-backup', "l’export doit utiliser le format Tempo")
  equal(exported.version, 1, 'la version du format doit être présente')
  equal(exported.games[0].id, 'new-game', "l’export doit inclure les parties restaurées")
  equal(exported.trainingAttempts[0].id, 'new-attempt', 'l'export doit inclure la progression')
  equal(exported.settings.pseudo, 'nouveau', 'l'export doit inclure les réglages')
  check(Number.isFinite(Date.parse(exported.exportedAt)), "la date d’export doit être un horodatage ISO valide")

  await assert.rejects(() => backup.restoreBackup({ ...validBackup, format: 'other' }), /Format de sauvegarde/)
  await assert.rejects(() => backup.restoreBackup({ ...validBackup, version: 2 }), /version incompatible/)
  await assert.rejects(() => backup.restoreBackup({ ...validBackup, games: [{ ...newGame, id: 42 }] }), /données.*invalides/)
  await assert.rejects(() => backup.restoreBackup({ ...validBackup, trainingAttempts: [{ ...newAttempt, outcome: 'unknown' }] }), /données.*invalides/)
  await assert.rejects(() => backup.restoreBackup({ ...validBackup, settings: { ...newSettings, lang: 'es' } }), /réglages.*invalides/)
  await assert.rejects(() => backup.restoreBackup({ ...validBackup, trainingAttempts: undefined }), /données attendues/)
  equal(gamesModule.loadGames()[0].id, 'new-game', 'un fichier invalide ne doit pas remplacer les parties')
  equal(settings.loadSettings().pseudo, 'nouveau', 'un fichier invalide ne doit pas remplacer les réglages')

  // Une panne après la première écriture doit restaurer les anciennes valeurs.
  storage.setItem(gamesModule.GAMES_KEY, [oldGame])
  storage.setItem(training.TRAINING_KEY, [oldAttempt])
  settings.saveSettings(oldSettings)
  failNextWriteFor = training.TRAINING_KEY
  await assert.rejects(() => backup.restoreBackup(validBackup), /Simulated local storage write failure/)
  equal(gamesModule.loadGames()[0].id, 'old-game', 'le rollback doit restaurer les parties précédentes')
  equal(training.loadTrainingAttempts()[0].id, 'old-attempt', 'le rollback doit restaurer les tentatives précédentes')
  equal(settings.loadSettings().pseudo, 'ancien', 'un échec de restauration ne doit pas modifier les réglages')

  console.log(`Profile and local-data regression checks: ${checks} assertions passed`)
} finally {
  await server.close()
}
