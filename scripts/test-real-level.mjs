// Tests de l'estimation du niveau réel (signals parties, problèmes, bots).
import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
})

let checks = 0
const equal = (actual, expected, message) => {
  checks += 1
  assert.equal(actual, expected, message)
}
const ok = (condition, message) => {
  checks += 1
  assert.ok(condition, message)
}

try {
  const realLevel = await server.ssrLoadModule('/src/analysis/realLevel.ts')

  const game = (result, oppRating) => ({
    id: `g${Math.random()}`,
    opponent: 'Adv',
    color: 'white',
    result,
    date: '2026-12-01T00:00:00.000Z',
    url: `https://www.chess.com/game/${Math.random()}`,
    timeClass: 'rapid',
    oppRating,
    errors: [],
  })
  const botGame = (difficulty, result) => ({
    id: `b${Math.random()}`,
    createdAt: 0,
    playerColor: 'white',
    difficulty,
    result,
    pgn: '*',
    moves: [],
  })
  const attempt = (puzzleRating, outcome) => ({
    id: `a${Math.random()}`,
    exerciseId: 'e',
    theme: 'fork',
    outcome,
    hintUsed: false,
    completedAt: 0,
    puzzleRating,
  })

  // 1. Parties seules : performance = moyenne Elo adverse corrigée par le score.
  const games = [
    ...Array.from({ length: 8 }, () => game('win', 1500)),
    ...Array.from({ length: 7 }, () => game('loss', 1500)),
  ]
  const onlyGames = realLevel.estimateRealLevel({ games, attempts: [], botGames: [] })
  equal(onlyGames.sources.find((s) => s.key === 'games').value, 1527, 'performance à 8/15 contre des 1500')
  equal(onlyGames.estimate, 1527, 'seul signal actif : il porte seul l’estimation')
  equal(onlyGames.confidence, 'provisional', '15 parties pesant 1.0 restent sous le seuil « solide »')
  equal(onlyGames.margin, 290, 'la marge reflète le poids total')

  // 2. Sans Elo adverse connu, les parties ne comptent pas comme des adversaires 0.
  const unrated = realLevel.estimateRealLevel({ games: [game('win', undefined), game('loss', undefined)], attempts: [], botGames: [] })
  equal(unrated.estimate, null, 'aucune partie notée : estimation impossible')
  equal(unrated.confidence, 'insufficient', 'confiance insuffisante sans données')

  // 3. Bots : deux difficultés, score parfait contre l’une, nul contre l’autre.
  const bots = [
    ...Array.from({ length: 4 }, () => botGame('beginner', 'win')),
    ...Array.from({ length: 4 }, () => botGame('strong', 'loss')),
  ]
  const onlyBots = realLevel.estimateRealLevel({ games: [], attempts: [], botGames: bots })
  const botsSource = onlyBots.sources.find((s) => s.key === 'bots')
  equal(botsSource.samples, 8, 'huit parties de bots comptent')
  equal(botsSource.value, 1400, 'score parfait à 800 et nul à 2000 donnent 1400 (±676 bornés)')

  // 4. Combinaison : l’estimation reste dans les bornes des signaux, tirée vers les signaux sûrs.
  const attempts = Array.from({ length: 30 }, (_, i) => attempt(1600, i % 2 === 0 ? 'independent' : 'solution'))
  const blended = realLevel.estimateRealLevel({ games, attempts, botGames: bots, chesscomRapid: 1400 })
  const values = blended.sources.filter((s) => s.value !== null).map((s) => s.value)
  ok(blended.estimate >= Math.min(...values) && blended.estimate <= Math.max(...values), 'l’estimation combinée reste entre les signaux')
  ok(Number.isFinite(blended.margin) && blended.margin >= 70 && blended.margin <= 420, 'la marge reste dans ses bornes')
  equal(blended.gap, blended.estimate - 1400, 'l’écart avec l’Elo Chess.com est calculé')
  ok(blended.confidence === 'fair' || blended.confidence === 'solid', 'trois signaux donnent une confiance correcte')

  // 5. Les problèmes sous-dix essais ne comptent pas (note encore trop instable).
  const fewPuzzles = realLevel.estimateRealLevel({ games: [], attempts: Array.from({ length: 9 }, () => attempt(1600, 'independent')), botGames: [] })
  equal(fewPuzzles.sources.find((s) => s.key === 'puzzles').value, null, 'neuf problèmes cotés : signal ignoré')
  equal(fewPuzzles.estimate, null, 'rien d’autre : pas d’estimation')

  // 6. Une estimation légère est provisoire, pas solide : une seule source courte.
  const light = realLevel.estimateRealLevel({ games: [], attempts: [], botGames: Array.from({ length: 3 }, () => botGame('casual', 'win')) })
  equal(light.estimate, 1876, 'trois victoires contre le bot 1200 plafonnent à 1200 + 676')
  equal(light.confidence, 'provisional', 'une seule source courte reste provisoire')
  equal(light.margin, 362, 'la marge est large sur un échantillon minuscule')

  // 7. Moins de trois observations : aucun signal exploitable, estimation refusée.
  const tiny = realLevel.estimateRealLevel({ games: [], attempts: [], botGames: [botGame('casual', 'win')] })
  equal(tiny.estimate, null, 'une seule partie de bot ne produit pas d’estimation')
  equal(tiny.confidence, 'insufficient', 'confiance insuffisante')

  console.log(`${checks} assertions passed`)
} finally {
  await server.close()
}
