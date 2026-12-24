import assert from 'node:assert/strict'
import { createServer } from 'vite'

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
  const data = await server.ssrLoadModule('/src/data/lichessPuzzles.ts')
  const selection = await server.ssrLoadModule('/src/analysis/puzzleSelection.ts')

  // 1. Lecture d'une réponse Lichess : retrouver la position de départ.
  const scholarFen = 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4'
  const response = (pgn, initialPly, solution = ['h5f7']) => ({
    game: { id: 'abc', pgn },
    puzzle: { id: 'p1', rating: 1432, plays: 10, solution, themes: ['mate', 'mateIn1'], initialPly },
  })
  const truncated = 'e4 e5 Qh5 Nc6 Bc4 Nf6'
  for (const ply of [4, 5, 6]) {
    equal(data.parsePuzzle(response(truncated, ply))?.fen, scholarFen, `un PGN coupé au départ doit donner la bonne position (initialPly=${ply})`)
  }
  equal(data.parsePuzzle(response(truncated + ' Qxf7#', 5))?.fen, scholarFen, 'un PGN plus long que le problème doit être coupé au bon endroit')
  equal(data.parsePuzzle(response('1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 {commentaire}', 5))?.fen, scholarFen, 'les numéros de coups et commentaires doivent être ignorés')
  const parsed = data.parsePuzzle(response(truncated, 5))
  equal(parsed.id, 'p1', 'l’identifiant doit être conservé')
  equal(parsed.rating, 1432, 'la difficulté doit être conservée')
  equal(parsed.themes.join(','), 'mate,mateIn1', 'les thèmes doivent être conservés')
  equal(parsed.solution.join(','), 'h5f7', 'la solution doit être conservée')
  equal(parsed.lastMove?.from, 'g8', 'le coup précédent (Nf6) doit donner la case de départ')
  equal(parsed.lastMove?.to, 'f6', 'le coup précédent (Nf6) doit donner la case d’arrivée')

  // 2. Réponses invalides : jamais de problème faux affiché.
  equal(data.parsePuzzle(response(truncated, 5, ['h5h8'])), null, 'une solution illégale doit être rejetée')
  equal(data.parsePuzzle(response(truncated, 5, ['zz'])), null, 'un coup mal formé doit être rejeté')
  equal(data.parsePuzzle(response(truncated, 5, [])), null, 'une solution vide doit être rejetée')
  equal(data.parsePuzzle(response('e4 e5 Qh9', 2)), null, 'un PGN illisible doit être rejeté')
  equal(data.parsePuzzle(null), null, 'null doit être rejeté')
  equal(data.parsePuzzle({ game: {}, puzzle: {} }), null, 'une réponse incomplète doit être rejetée')
  equal(data.parsePuzzle({ game: { pgn: truncated }, puzzle: { id: 1, rating: 1, solution: ['h5f7'] } }), null, 'un identifiant de mauvais type doit être rejeté')

  // 3. Appel réseau simulé : codes d'erreur.
  const realFetch = globalThis.fetch
  const mockFetch = (impl) => { globalThis.fetch = impl }
  let requested = ''
  mockFetch(async (url) => { requested = String(url); return new Response(JSON.stringify(response(truncated, 5)), { status: 200 }) })
  const fetched = await data.fetchNextPuzzle('fork', 'harder')
  equal(fetched.fen, scholarFen, 'une réponse valide doit produire un problème')
  check(requested.includes('angle=fork') && requested.includes('difficulty=harder'), 'le thème et la difficulté doivent être demandés')

  // 3. Un problème déjà résolu ne doit jamais être renvoyé comme nouvel exercice.
  let puzzleFetches = 0
  mockFetch(async () => {
    puzzleFetches += 1
    const id = puzzleFetches === 1 ? 'p1' : 'p2'
    return new Response(JSON.stringify(response(truncated, 5, ['h5f7']).replace ? {} : { game: { id: 'abc', pgn: truncated }, puzzle: { id, rating: 1432, plays: 10, solution: ['h5f7'], themes: ['mate'], initialPly: 5 } }), { status: 200 })
  })
  const unseen = await data.fetchNextUnseenPuzzle('fork', 'normal', new Set(['p1']))
  equal(unseen.id, 'p2', 'un problème déjà résolu doit être ignoré au profit du suivant')
  equal(puzzleFetches, 2, 'une seconde demande doit être faite après un doublon')
  mockFetch(async () => new Response(JSON.stringify({ game: { id: 'abc', pgn: truncated }, puzzle: { id: 'p1', rating: 1432, plays: 10, solution: ['h5f7'], themes: ['mate'], initialPly: 5 } }), { status: 200 }))
  let repeatedCode = 'ok'
  try { await data.fetchNextUnseenPuzzle('fork', 'normal', new Set(['p1']), undefined, 2) } catch (error) { repeatedCode = error.code }
  equal(repeatedCode, 'repeated', 'si Lichess ne renvoie que des problèmes déjà résolus, un état explicite doit être renvoyé')
  const codeOf = async () => {
    try { await data.fetchNextPuzzle('fork', 'normal'); return 'ok' } catch (error) { return error.code }
  }
  mockFetch(async () => new Response('{}', { status: 429 }))
  equal(await codeOf(), 'rate-limit', 'HTTP 429 doit être signalé comme limite de débit')
  mockFetch(async () => new Response('{}', { status: 500 }))
  equal(await codeOf(), 'http', 'HTTP 500 doit être signalé comme erreur HTTP')
  mockFetch(async () => { throw new TypeError('Failed to fetch') })
  equal(await codeOf(), 'network', 'une erreur réseau doit être signalée comme telle')
  mockFetch(async () => new Response('pas du json', { status: 200 }))
  equal(await codeOf(), 'invalid', 'une réponse non JSON doit être signalée comme invalide')
  mockFetch(async () => new Response(JSON.stringify({ game: {}, puzzle: {} }), { status: 200 }))
  equal(await codeOf(), 'invalid', 'un problème illisible doit être signalé comme invalide')
  globalThis.fetch = realFetch

  // 4. Choix du thème : pondéré par la faiblesse, jamais figé.
  let seed = 42
  const random = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296
  const priorities = ['fork', 'pin', 'mate', 'skewer', 'promotion']
  equal(selection.choosePuzzlePlan(priorities, [], () => 0).theme, 'fork', 'un tirage minimal doit donner le thème le plus faible')
  equal(selection.choosePuzzlePlan(priorities, [], () => 0.999).theme, 'skewer', 'un tirage maximal doit donner le 4e thème (au plus quatre thèmes)')
  const counts = {}
  for (let index = 0; index < 4000; index += 1) {
    const plan = selection.choosePuzzlePlan(priorities, [], random)
    counts[plan.theme] = (counts[plan.theme] ?? 0) + 1
  }
  check(counts.fork > counts.pin && counts.pin > counts.mate && counts.mate > counts.skewer, 'le thème le plus faible doit être le plus fréquent')
  check(counts.skewer > 200, 'les thèmes moins prioritaires doivent quand même revenir')
  equal(counts.promotion, undefined, 'seuls les quatre premiers thèmes sont tirés')
  equal(selection.choosePuzzlePlan(['fork'], [], random).angle, 'fork', 'un thème Tempo doit être traduit en thème Lichess')
  equal(selection.choosePuzzlePlan(['double-check'], [], random).angle, 'doubleCheck', 'l’échec double doit devenir doubleCheck')
  const fundamentals = new Set()
  for (let index = 0; index < 200; index += 1) fundamentals.add(selection.choosePuzzlePlan([], [], random).theme)
  check(fundamentals.size >= 3, 'sans faiblesse connue, plusieurs thèmes de base doivent être proposés')
  const unmapped = selection.choosePuzzlePlan(['blunder', 'mistake'], [], random)
  check(unmapped.angle && selection.themeForAngle(unmapped.angle), 'des catégories sans équivalent Lichess ne doivent pas être demandées')

  // 5. Difficulté proportionnée aux résultats.
  const progress = (attempts, independent, rate = null) => [{ theme: 'fork', attempts, independent, assisted: attempts - independent, solutionsShown: 0, hintsUsed: 0, recentIndependentRate: rate, previousIndependentRate: null, trend: 'insufficient' }]
  equal(selection.difficultyFor('fork', progress(3, 3)), 'normal', 'moins de cinq tentatives : difficulté normale')
  equal(selection.difficultyFor('fork', progress(10, 9)), 'harder', 'un thème maîtrisé doit monter en difficulté')
  equal(selection.difficultyFor('fork', progress(10, 2)), 'easier', 'un thème en échec doit baisser en difficulté')
  equal(selection.difficultyFor('fork', progress(10, 6)), 'normal', 'un résultat moyen garde la difficulté normale')
  equal(selection.difficultyFor('fork', progress(10, 2, 0.9)), 'harder', 'le taux récent prime sur le taux global')
  equal(selection.difficultyFor(null, progress(10, 9)), 'normal', 'un thème libre sans équivalent reste normal')
  equal(selection.planForAngle('discoveredAttack', []).source, 'free', 'un thème libre doit être signalé comme tel')
  equal(selection.choosePuzzlePlan(['fork'], [], random).source, 'weakness', 'une faiblesse connue doit être signalée comme telle')
  equal(selection.choosePuzzlePlan([], [], random).source, 'basics', 'sans faiblesse connue, la source est « thème de base »')
  equal(selection.planForAngle('discoveredAttack', []).theme, 'discovered-attack', 'un thème libre doit retrouver son thème Tempo')

  // 6. Note tactique : monte avec les réussites difficiles, baisse avec les échecs, ignore ce qui n'est pas mesuré.
  const rating = await server.ssrLoadModule('/src/analysis/tacticalRating.ts')
  let clock = 1000
  const attempt = (theme, outcome, puzzleRating) => ({ id: String(clock), exerciseId: `lichess:${clock}`, theme, outcome, hintUsed: false, completedAt: (clock += 1000), ...(puzzleRating === undefined ? {} : { puzzleRating }) })
  equal(rating.computeTacticalRatings([]).overall, null, 'sans problème, aucune note')
  equal(rating.computeTacticalRatings([attempt('fork', 'independent')]).overall, null, 'un exercice sans difficulté mesurée ne compte pas')
  const wins = Array.from({ length: 10 }, () => attempt('fork', 'independent', 1500))
  const won = rating.computeTacticalRatings(wins)
  check(won.overall.rating > 1500, 'réussir des problèmes fait monter la note')
  equal(won.overall.provisional, false, 'dix problèmes suffisent pour sortir du provisoire')
  equal(won.overall.trend, 'improving', 'une série de réussites est une progression')
  equal(won.overall.history.length, 11, 'la courbe a un point de départ puis un point par problème')
  check(won.overall.history.every((point, index, all) => index === 0 || point.rating > all[index - 1].rating), 'chaque réussite à difficulté égale fait monter la note')
  const lost = rating.computeTacticalRatings(Array.from({ length: 10 }, () => attempt('fork', 'solution', 1500)))
  check(lost.overall.rating < 1500, 'échouer fait baisser la note')
  equal(lost.overall.trend, 'declining', 'une série d’échecs est une régression')
  const hard = rating.computeTacticalRatings([attempt('fork', 'independent', 2200)]).overall.rating
  const easy = rating.computeTacticalRatings([attempt('fork', 'independent', 1200)]).overall.rating
  check(hard > easy, 'réussir un problème difficile rapporte plus qu’un facile')
  const failEasy = rating.computeTacticalRatings([attempt('fork', 'solution', 1200)]).overall.rating
  const failHard = rating.computeTacticalRatings([attempt('fork', 'solution', 2200)]).overall.rating
  check(failEasy < failHard, 'rater un problème facile coûte plus qu’un difficile')
  const helped = rating.computeTacticalRatings([attempt('fork', 'assisted', 1500)]).overall.rating
  const clean = rating.computeTacticalRatings([attempt('fork', 'independent', 1500)]).overall.rating
  check(helped < clean && helped < 1500, 'une réussite avec aide rapporte moins qu’une réussite propre, et reste en dessous de la note de départ')
  const peakThenSlump = rating.computeTacticalRatings([...wins, ...Array.from({ length: 10 }, () => attempt('fork', 'solution', 1500))])
  check(peakThenSlump.overall.rating < Math.max(...peakThenSlump.overall.history.map((point) => point.rating)), 'après une série d’échecs, la note redescend sous son sommet')
  equal(peakThenSlump.overall.trend, 'declining', 'la régression récente est détectée')
  const mixed = rating.computeTacticalRatings([...Array.from({ length: 6 }, () => attempt('fork', 'independent', 1600)), ...Array.from({ length: 6 }, () => attempt('pin', 'solution', 1400)), attempt('mate', 'independent')])
  equal(mixed.themes.length, 2, 'chaque thème a sa propre note (les exercices non mesurés sont ignorés)')
  check(mixed.themes[0].theme === 'pin' && mixed.themes[0].rating < mixed.themes[1].rating, 'les thèmes sont triés du plus faible au plus fort')
  equal(rating.computeTacticalRatings(wins.slice(0, 3)).overall.change, null, 'moins de cinq problèmes : pas d’évolution annoncée')
  equal(rating.difficultyForRating(1500), 'normal', 'note moyenne : difficulté normale')
  equal(rating.difficultyForRating(1800), 'harder', 'note élevée : problèmes plus difficiles')
  equal(rating.difficultyForRating(2100), 'hardest', 'note très élevée : difficulté maximale')
  equal(rating.difficultyForRating(1200), 'easier', 'note basse : problèmes plus faciles')
  equal(rating.difficultyForRating(900), 'easiest', 'note très basse : difficulté minimale')
  equal(selection.difficultyFor('fork', progress(10, 9), { fork: 1200 }), 'easier', 'la note mesurée prime sur le taux de réussite')
  equal(selection.planForAngle('fork', [], { fork: 1850 }).difficulty, 'harder', 'un thème libre utilise aussi la note mesurée')

  console.log(`Lichess puzzle regression checks: ${checks} assertions passed`)
} finally {
  await server.close()
}
