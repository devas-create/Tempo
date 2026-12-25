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
  const { buildPlayerProfile, buildTrainingFocus } = await server.ssrLoadModule('/src/analysis/playerProfile.ts')
  const metrics = await server.ssrLoadModule('/src/analysis/metrics.ts')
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

  // Le plan longitudinal doit conserver tous les axes établis, sans couper les faiblesses à deux.
  const completeFocus = buildTrainingFocus([
    { key: 'opening', status: 'persistent-weakness', score: 30, previousScore: 32, change: -2, recentGames: 10, previousGames: 10, recentPositions: 30, previousPositions: 30 },
    { key: 'middlegame', status: 'persistent-weakness', score: 40, previousScore: 42, change: -2, recentGames: 10, previousGames: 10, recentPositions: 30, previousPositions: 30 },
    { key: 'endgame', status: 'persistent-weakness', score: 50, previousScore: 52, change: -2, recentGames: 10, previousGames: 10, recentPositions: 30, previousPositions: 30 },
    { key: 'conversion', status: 'weakness-improving', score: 54, previousScore: 48, change: 6, recentGames: 10, previousGames: 10, recentPositions: 30, previousPositions: 30 },
    { key: 'recovery', status: 'declining', score: 60, previousScore: 68, change: -8, recentGames: 10, previousGames: 10, recentPositions: 30, previousPositions: 30 },
    { key: 'tactics', status: 'strength', score: 85, previousScore: 83, change: 2, recentGames: 10, previousGames: 10, recentPositions: 30, previousPositions: 30 },
    { key: 'antiblunder', status: 'strength-improving', score: 90, previousScore: 82, change: 8, recentGames: 10, previousGames: 10, recentPositions: 30, previousPositions: 30 },
    { key: 'consistency', status: 'insufficient', score: null, previousScore: null, change: null, recentGames: 10, previousGames: 10, recentPositions: 0, previousPositions: 0 },
  ])
  equal(completeFocus.length, 7, 'le plan doit inclure toutes les compétences établies et ignorer les données insuffisantes')
  equal(completeFocus.filter((item) => item.kind === 'target').length, 3, 'aucune faiblesse persistante ne doit être masquée par une limite arbitraire')
  equal(completeFocus[0].key, 'opening', 'la faiblesse persistante la plus basse passe en premier')
  equal(completeFocus[1].key, 'middlegame', 'la deuxième faiblesse persistante reste visible')
  equal(completeFocus[2].key, 'endgame', 'la troisième faiblesse persistante reste visible')
  check(completeFocus.some((item) => item.key === 'recovery' && item.kind === 'consolidate'), 'une compétence intermédiaire en recul doit entrer dans le plan')
  check(completeFocus.some((item) => item.key === 'conversion' && item.kind === 'consolidate'), 'une difficulté en amélioration doit être consolidée')
  equal(completeFocus.at(-1).kind, 'maintain', 'les points forts doivent être entretenus après les cibles et consolidations')
  check(!completeFocus.some((item) => item.key === 'consistency'), 'un domaine sans preuve ne doit pas recevoir de plan')
  const progressingFocus = buildTrainingFocus([
    { key: 'middlegame', status: 'progressing', score: 65, previousScore: 58, change: 7, recentGames: 10, previousGames: 10, recentPositions: 30, previousPositions: 30 },
  ])
  equal(progressingFocus.length, 1, 'une compétence intermédiaire en progression doit entrer dans le plan')
  equal(progressingFocus[0].kind, 'consolidate', 'une compétence intermédiaire en progrès doit être consolidée')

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

  // Les parties importées sans coups analysés ne doivent pas remplir les fenêtres
  // ni évincer des parties exploitables du profil longitudinal.
  const validProfileGames = profileGames(200, 0)
  const unanalysedGames = Array.from({ length: 10 }, (_, index) => ({
    id: 'unanalysed-' + index,
    opponent: 'test',
    color: 'white',
    result: 'draw',
    date: new Date(Date.UTC(2026, 1, index + 1)).toISOString(),
    url: '',
    timeClass: 'rapid',
    errors: [],
    moves: [],
  }))
  const profileWithUnanalysedGames = buildPlayerProfile([...validProfileGames, ...unanalysedGames])
  equal(profileWithUnanalysedGames.analyzedGames, 20, 'les parties sans coups analysés ne doivent pas compter dans le profil')
  equal(profileWithUnanalysedGames.recentGames, 10, 'les parties sans coups ne doivent pas remplir la fenêtre récente')
  equal(profileWithUnanalysedGames.previousGames, 10, 'les parties sans coups ne doivent pas évincer la fenêtre précédente')
  equal(profileWithUnanalysedGames.skills.find((item) => item.key === 'endgame').status, 'strength-improving', 'les tendances doivent être calculées sur les seules parties réellement analysées')

  // Seuil de cinq parties par fenêtre, avec vingt positions exactement.
  const makeWindowGame = (id, day, beforeCp, moveCount) => ({
    id,
    opponent: 'test',
    color: 'white',
    result: 'draw',
    date: new Date(Date.UTC(2026, 0, day)).toISOString(),
    url: '',
    timeClass: 'rapid',
    errors: [],
    moves: Array.from({ length: moveCount }, (_, index) => ({
      ply: index + 1,
      san: 'Ke2',
      beforeCp,
      afterCp: 0,
      fen: endgameFen,
    })),
  })
  const exactMinimumProfile = buildPlayerProfile([
    ...Array.from({ length: 5 }, (_, index) => makeWindowGame('min-old-' + index, index + 1, 50, 4)),
    ...Array.from({ length: 10 }, (_, index) => makeWindowGame('min-new-' + index, index + 6, 50, 2)),
  ])
  equal(exactMinimumProfile.previousGames, 5, 'cinq parties doivent constituer la fenêtre précédente minimale')
  equal(exactMinimumProfile.skills.find((item) => item.key === 'endgame').status, 'strength', 'cinq parties et vingt positions doivent suffire exactement')
  const tooFewGamesProfile = buildPlayerProfile([
    ...Array.from({ length: 4 }, (_, index) => makeWindowGame('few-old-' + index, index + 1, 50, 5)),
    ...Array.from({ length: 10 }, (_, index) => makeWindowGame('few-new-' + index, index + 5, 50, 2)),
  ])
  equal(tooFewGamesProfile.previousGames, 4, 'quatre parties doivent rester sous le seuil de comparaison')
  equal(tooFewGamesProfile.skills.find((item) => item.key === 'endgame').status, 'insufficient', 'vingt positions ne compensent pas une fenêtre avec trop peu de parties')

  // Métriques générales : seuils d'échantillon, estimation et séries.
  const worst = metrics.worstDomains([
    { key: 'opening', score: 10, sampleSize: 19 },
    { key: 'middlegame', score: 60, sampleSize: 20 },
    { key: 'endgame', score: 30, sampleSize: 40 },
  ], 3)
  equal(worst.length, 2, 'les domaines sous vingt observations doivent être exclus des priorités')
  equal(worst[0].key, 'endgame', 'les domaines éligibles doivent être triés du score le plus faible au plus élevé')
  const ratings = metrics.estimateSkillRatings([
    { key: 'opening', score: 100, sampleSize: 10 },
    { key: 'middlegame', score: 0, sampleSize: 10 },
    { key: 'endgame', score: 50, sampleSize: 0 },
  ], 1200)
  equal(ratings[0].rating, 1600, "l’estimation doit ancrer le domaine fort sur le classement fourni")
  equal(ratings[1].rating, 800, "l’estimation doit ajuster le domaine faible par rapport à la moyenne observée")
  equal(ratings[2].rating, null, 'un domaine sans observations ne doit pas recevoir de classement')
  const analyzedBlunderGame = {
    id: 'analyzed-blunder',
    opponent: 'test',
    color: 'white',
    result: 'loss',
    date: '2026-03-01',
    url: '',
    timeClass: 'rapid',
    errors: [{ category: 'blunder' }],
    moves: [{ ply: 1, san: 'e4', beforeCp: 0, afterCp: 0, fen: openingFen }],
  }
  const unanalysedMetricGames = Array.from({ length: 9 }, (_, index) => ({
    id: 'unanalysed-' + index,
    opponent: 'test',
    color: 'white',
    result: 'draw',
    date: '2026-03-' + String(index + 2).padStart(2, '0'),
    url: '',
    timeClass: 'rapid',
    errors: [],
    moves: [],
  }))
  equal(
    metrics.computeMetrics([analyzedBlunderGame, ...unanalysedMetricGames]).blundersPerGame,
    1,
    'les parties sans coups analysés ne doivent pas diluer le taux de gaffes par partie analysée',
  )
  equal(
    metrics.computeMetrics(unanalysedMetricGames).blundersPerGame,
    0,
    'sans partie analysée, le taux de gaffes doit rester neutre',
  )
  check(metrics.moveAccuracy(50, 50) > 99.9, 'un coup sans perte de chances de gain doit avoir une précision maximale')
  check(metrics.moveAccuracy(10000, -10000) >= 0 && metrics.moveAccuracy(10000, -10000) <= 100, 'la précision doit rester bornée entre zéro et cent')
  equal(metrics.gameAccuracy({ color: 'white', moves: [], errors: [] }), null, 'une partie sans coups analysés ne doit pas avoir de précision')
  equal(metrics.gameAccuracy({
    id: 'perfect',
    opponent: 'test',
    color: 'white',
    result: 'draw',
    date: '2026-01-01',
    url: '',
    timeClass: 'rapid',
    errors: [],
    moves: [{ ply: 1, san: 'Ke2', beforeCp: 0, afterCp: 0 }],
  }), 100, "une partie sans perte d’évaluation doit avoir une précision maximale")
  const ratingGames = [
    { myRating: 1300, timeClass: 'rapid', date: '2026-02-01' },
    { myRating: 1200, timeClass: 'blitz', date: '2026-01-01' },
    { myRating: 1250, timeClass: 'rapid', date: '2026-01-15' },
  ]
  const rapidSeries = metrics.ratingSeries(ratingGames, 'rapid')
  equal(rapidSeries.length, 2, 'la série de classement doit respecter le mode demandé')
  equal(rapidSeries[0].rating, 1250, 'la série de classement doit être triée chronologiquement')
  equal(metrics.sparklinePath([5], 100, 100), '', 'une seule valeur ne doit pas produire de tracé')
  equal(metrics.sparklinePath([1, 2], 100, 100), 'M2.0 98.0 L98.0 2.0', 'le tracé doit respecter les bornes et le padding')
  const sanitizedWhite = metrics.sanitizeCpSeries([{ beforeCp: 15000, afterCp: 0, ply: 1, san: 'x' }], 'white')
  const sanitizedBlack = metrics.sanitizeCpSeries([{ beforeCp: 15000, afterCp: 0, ply: 1, san: 'x' }], 'black')
  equal(sanitizedWhite[0], 10000, 'les évaluations extrêmes doivent être bornées pour les blancs')
  equal(sanitizedBlack[0], -10000, 'les évaluations doivent être inversées et bornées pour les noirs')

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
    ...Array.from({ length: 10 }, (_, index) => makeAttempt(
      'old-' + index,
      index + 1,
      index < 4 ? 'independent' : index === 4 ? 'assisted' : 'solution',
      'fork',
      index === 4,
    )),
    ...Array.from({ length: 10 }, (_, index) => makeAttempt(
      'new-' + index,
      index + 11,
      index < 6 ? 'independent' : index === 6 ? 'assisted' : 'solution',
      'fork',
      index === 6,
    )),
    makeAttempt('other-1', 21, 'independent', 'pin'),
  ]
  const progress = training.summarizeTrainingProgress(attempts)
  const forkProgress = progress.find((item) => item.theme === 'fork')
  equal(forkProgress.attempts, 20, 'les tentatives doivent être regroupées par thème')
  equal(forkProgress.recentIndependentRate, 0.6, 'le taux récent doit refléter les réussites autonomes')
  equal(forkProgress.previousIndependentRate, 0.4, 'le taux précédent doit refléter les réussites autonomes')
  equal(forkProgress.trend, 'improving', 'une progression autonome nette doit être identifiée')
  equal(forkProgress.hintsUsed, 2, 'les indices utilisés doivent être comptabilisés')
  equal(progress.find((item) => item.theme === 'pin').trend, 'insufficient', 'un thème avec trop peu de tentatives ne doit pas avoir de tendance')

  storage.setItem(training.TRAINING_KEY, [attempts[0], { ...attempts[1], outcome: 'invalid' }, null])
  equal(training.loadTrainingAttempts().length, 1, 'les tentatives locales invalides doivent être filtrées')
  const beforeRecord = training.loadTrainingAttempts().length
  await training.recordTrainingAttempt({ exerciseId: 'recorded', theme: 'fork', outcome: 'independent', hintUsed: false })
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
  equal(exported.trainingAttempts[0].id, 'new-attempt', "l’export doit inclure la progression")
  equal(exported.settings.pseudo, 'nouveau', "l’export doit inclure les réglages")
  check(Number.isFinite(Date.parse(exported.exportedAt)), "la date d’export doit être un horodatage ISO valide")

  await assert.rejects(() => backup.restoreBackup({ ...validBackup, format: 'other' }), /Format de sauvegarde/)
  await assert.rejects(() => backup.restoreBackup({ ...validBackup, version: 2 }), /version incompatible/)
  await assert.rejects(() => backup.restoreBackup({ ...validBackup, games: [{ ...newGame, id: 42 }] }), /données.*invalides/)
  await assert.rejects(() => backup.restoreBackup({
    ...validBackup,
    games: [{ ...newGame, moves: [{ ply: 1, san: 'e4', beforeCp: Number.NaN, afterCp: 0 }] }],
  }), /données.*invalides/, 'une évaluation non finie doit invalider la sauvegarde')
  await assert.rejects(() => backup.restoreBackup({
    ...validBackup,
    games: [{ ...newGame, allMoves: [{ ply: 1, color: 'white', san: 'e4', fen: 'fen', beforeCp: 0, afterCp: 0, lossCp: 0, dropWinPct: 0, category: 'unknown', bestMate: null, afterMate: null }] }],
  }), /données.*invalides/, 'un diagnostic avec une catégorie inconnue doit être rejeté')
  await assert.rejects(() => backup.restoreBackup({
    ...validBackup,
    games: [{ ...newGame, allCp: [0, 'not-a-score'] }],
  }), /données.*invalides/, 'une courbe contenant une valeur non numérique doit être rejetée')
  await assert.rejects(() => backup.restoreBackup({
    ...validBackup,
    games: [{ ...newGame, engineKind: 'unknown-engine' }],
  }), /données.*invalides/, 'une identité moteur inconnue doit être rejetée')
  await assert.rejects(() => backup.restoreBackup({
    ...validBackup,
    games: [{ ...newGame, analysisProfile: { id: 'broken', baseDepth: -1 } }],
  }), /données.*invalides/, 'un profil Stockfish incomplet doit être rejeté')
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

  // Le premier coup des Blancs porte le numéro 0 : la restauration doit l'accepter.
  const backupModule = await server.ssrLoadModule('/src/data/backup.ts')
  const firstMove = backupModule.createBackup()
  firstMove.games = [{ id: 'ply-zero', opponent: 'x', color: 'white', result: 'win', date: '2026-01-01', url: '', timeClass: 'rapid',
    moves: [{ ply: 0, san: 'e4', beforeCp: 20, afterCp: 20 }],
    errors: [{ ply: 0, san: 'e4', lossCp: 0, category: 'inaccuracy' }] }]
  await backupModule.restoreBackup(JSON.parse(JSON.stringify(firstMove)))
  check(true, 'une sauvegarde contenant le coup 0 est restaurée')

  console.log(`Profile and local-data regression checks: ${checks} assertions passed`)
} finally {
  await server.close()
}
