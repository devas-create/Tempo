// Vérifie que le profil ne transforme pas des proxys fragiles en étiquettes de style.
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
const close = (actual, expected, message) => {
  checks += 1
  assert.ok(actual !== null && Math.abs(actual - expected) < 1e-9, message)
}

try {
  const module = await server.ssrLoadModule('/src/analysis/playerStyle.ts')
  const game = (id, result = 'win', opponentSan = 'Nf6', color = 'white') => ({
    id, opponent: 'Opponent', color, result, date: '2026-12-01T00:00:00.000Z',
    url: 'https://example.test/' + id, timeClass: 'rapid',
    moves: [
      { ply: 0, san: 'Qh5+' },
      { ply: 2, san: 'Qxe5' },
    ],
    allMoves: [
      { ply: 0, color: 'white', san: 'Qh5+', dropWinPct: 5 },
      { ply: 1, color: 'black', san: opponentSan, dropWinPct: 95 },
      { ply: 2, color: 'white', san: 'Qxe5', dropWinPct: 10 },
    ],
    errors: [],
  })

  const one = module.detectPlayerStyle([game('one')])
  equal(one.games, 1, 'une partie exploitable')
  equal(one.sufficient, false, 'une partie ne suffit pas')
  equal(one.decisions, 2, 'seuls les coups du joueur sont comptés')
  equal(one.engineDecisions, 2, 'seuls les évaluations des coups du joueur sont comptées')
  close(one.features.checkRate, 0.5, 'taux d’échecs calculé sur les coups du joueur')
  close(one.features.captureRate, 0.5, 'taux de prises calculé sur les coups du joueur')
  close(one.features.averageWinChanceLoss, 7.5, 'perte moyenne calculée sur les coups du joueur')

  const changedOpponent = module.detectPlayerStyle([game('two', 'loss', 'Qh4+')])
  close(changedOpponent.features.checkRate, one.features.checkRate, 'changer les coups adverses ne change pas les mesures du joueur')
  close(changedOpponent.features.averageWinChanceLoss, one.features.averageWinChanceLoss, 'la perte mesurée reste limitée aux décisions du joueur')

  const five = module.detectPlayerStyle([
    game('a'), game('b'), game('c'), game('d'), game('e'),
  ])
  equal(five.sufficient, true, 'cinq parties autorisent seulement l’affichage descriptif')
  equal(Object.hasOwn(five, 'dominant'), false, 'aucune étiquette de style dominant')
  equal(Object.hasOwn(five, 'styles'), false, 'aucun score de style synthétique')

  const legacy = {
    ...game('legacy'),
    allMoves: undefined,
    moves: [{ ply: 0, san: 'Qh5+' }, { ply: 2, san: 'Qxe5' }],
  }
  const oldData = module.detectPlayerStyle([legacy, legacy, legacy, legacy, legacy])
  equal(oldData.engineDecisions, 0, 'les anciennes parties ne sont pas réévaluées artificiellement')
  equal(oldData.features.averageWinChanceLoss, null, 'absence de données moteur affichée comme inconnue')
  close(oldData.features.checkRate, 0.5, 'les faits SAN restent exploitables sur les anciennes parties')

  const noMoves = module.detectPlayerStyle([])
  equal(noMoves.games, 0, 'aucune partie exploitable')
  equal(noMoves.features.averageWinChanceLoss, null, 'aucune mesure inventée sans données')

  console.log(`${checks} assertions passed`)
} finally {
  await server.close()
}
