// Tests de l'estimation du niveau réel (signaux parties rapides et bots ; puzzles exclus).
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

  // 1. Performance Elo logistique contre un groupe d'adversaires de même niveau.
  const games = [
    ...Array.from({ length: 8 }, () => game('win', 1500)),
    ...Array.from({ length: 7 }, () => game('loss', 1500)),
  ]
  const onlyGames = realLevel.estimateRealLevel({ games, botGames: [] })
  equal(onlyGames.sources.find((s) => s.key === 'games').value, 1523, 'performance logistique à 8/15 contre des 1500')
  equal(onlyGames.estimate, 1523, 'seul signal actif : il porte seul l’estimation')
  equal(onlyGames.confidence, 'provisional', '15 parties pesant 1.0 restent sous le seuil « solide »')
  equal(onlyGames.margin, 290, 'la marge reflète le poids total')

  // 2. Sans Elo adverse connu, les parties ne comptent pas comme des adversaires 0.
  const unrated = realLevel.estimateRealLevel({ games: [game('win', undefined), game('loss', undefined)], botGames: [] })
  equal(unrated.estimate, null, 'aucune partie notée : estimation impossible')
  equal(unrated.confidence, 'insufficient', 'confiance insuffisante sans données')

  // 3. Adversaires de niveaux différents : le score attendu est résolu individuellement.
  const mixedOpponents = [
    game('win', 1000), game('win', 1200), game('draw', 1600),
    game('loss', 1800), game('loss', 2000), game('loss', 2200),
  ]
  const mixed = realLevel.estimateRealLevel({ games: mixedOpponents, botGames: [] })
  ok(mixed.sources[0].value !== null && mixed.sources[0].value > 400 && mixed.sources[0].value < 3000,
    'les adversaires de niveaux différents produisent une performance finie et bornée')

  // 4. Les résultats parfaits/nuls restent bornés à ±400 de la moyenne adverse.
  const perfect = realLevel.estimateRealLevel({ games: Array.from({ length: 3 }, () => game('win', 1500)), botGames: [] })
  equal(perfect.estimate, 1900, 'trois victoires ne dépassent pas +400 de la moyenne adverse')
  const zero = realLevel.estimateRealLevel({ games: Array.from({ length: 3 }, () => game('loss', 1500)), botGames: [] })
  equal(zero.estimate, 1100, 'trois défaites ne descendent pas sous -400 de la moyenne adverse')

  // 5. Bots : deux difficultés, score parfait contre l’une et défaites contre l’autre.
  const bots = [
    ...Array.from({ length: 4 }, () => botGame('beginner', 'win')),
    ...Array.from({ length: 4 }, () => botGame('strong', 'loss')),
  ]
  const onlyBots = realLevel.estimateRealLevel({ games: [], botGames: bots })
  const botsSource = onlyBots.sources.find((s) => s.key === 'bots')
  equal(botsSource.samples, 8, 'huit parties de bots comptent')
  equal(botsSource.value, 1400, 'victoires contre bot 800 et défaites contre bot 2000 donnent 1400')

  // 6. Combinaison : deux signaux sur la même échelle, l’estimation reste entre eux.
  const blended = realLevel.estimateRealLevel({ games, botGames: bots, chesscomRapid: 1400 })
  const values = blended.sources.filter((s) => s.value !== null).map((s) => s.value)
  ok(blended.estimate >= Math.min(...values) && blended.estimate <= Math.max(...values), 'l’estimation combinée reste entre les signaux')
  equal(blended.estimate, 1472, 'parties 1523 (poids 1) et bots 1400 (poids 0.7) : moyenne pondérée 1472')
  ok(Number.isFinite(blended.margin) && blended.margin >= 70 && blended.margin <= 420, 'la marge reste dans ses bornes')
  equal(blended.gap, blended.estimate - 1400, 'l’écart avec l’Elo Chess.com est calculé')
  equal(blended.confidence, 'fair', 'parties pleines + bots à 0.7 : confiance honnête')
  equal(blended.margin, 199, 'la marge diminue avec deux sources concordantes')

  // 7. Les puzzles ne sont jamais un signal de l’estimation : échelle Lichess ≠ Chess.com.
  equal(blended.sources.length, 2, 'seuls « games » et « bots » sont des sources')
  ok(!blended.sources.some((s) => s.key === 'puzzles'), 'aucune source « puzzles »')

  // 8. Une estimation légère est provisoire, pas solide : une seule source courte.
  const light = realLevel.estimateRealLevel({ games: [], botGames: Array.from({ length: 3 }, () => botGame('casual', 'win')) })
  equal(light.estimate, 1876, 'trois victoires contre le bot 1200 plafonnent à 1200 + 676')
  equal(light.confidence, 'provisional', 'une seule source courte reste provisoire')
  equal(light.margin, 362, 'la marge est large sur un échantillon minuscule')

  // 9. Moins de trois observations : aucun signal exploitable, estimation refusée.
  const tiny = realLevel.estimateRealLevel({ games: [], botGames: [botGame('casual', 'win')] })
  equal(tiny.estimate, null, 'une seule partie de bot ne produit pas d’estimation')
  equal(tiny.confidence, 'insufficient', 'confiance insuffisante')

  console.log(`${checks} assertions passed`)
} finally {
  await server.close()
}
