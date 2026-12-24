// Tests du profil de style du joueur : mesures par décision, vraies positions légales incluses.
import assert from 'node:assert/strict'
import { Chess } from 'chess.js'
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
  const playerStyle = await server.ssrLoadModule('/src/analysis/playerStyle.ts')

  // Construit une partie légale avec chess.js : fens réelles, sans et courbe.
  const realGame = (sanList, cpMaker, result = 'win', drop = 2, color = 'white') => {
    const board = new Chess()
    const fens = [board.fen()]
    for (const san of sanList) {
      board.move(san)
      fens.push(board.fen())
    }
    const sans = board.history()
    const allMoves = sans.map((san, ply) => ({
      ply,
      color: ply % 2 === 0 ? 'white' : 'black',
      san,
      dropWinPct: drop,
    }))
    const myMoves = sans.filter((_, index) => index % 2 === (color === 'white' ? 0 : 1))
    return {
      id: String(Math.random()),
      opponent: 'Adv',
      color,
      result,
      date: '2026-12-01T00:00:00.000Z',
      url: 'https://www.chess.com/game/x' + Math.random(),
      timeClass: 'rapid',
      moves: sans.map((san, ply) => ({ ply, san })).filter((move) => allMoves[move.ply].color === color),
      allMoves,
      allSans: sans,
      allFens: fens,
      allCp: cpMaker(sans.length),
      errors: [],
    }
  }

  // Attaque réelle et légale : la dame pressionne la zone du roi encore en centre,
  // avec un sacrifice (Qxf7+) qui fait voler l'évaluation.
  const attackLine = ['e4', 'e5', 'Qh5', 'Nc6', 'Qxf7+', 'Kxf7', 'Bc4+', 'Ke7', 'd4', 'Nf6']
  const attackCp = [20, 0, 100, 80, -100, -400, -380, -370, -360, -300, -260]
  const flatCp = (n) => Array.from({ length: n + 1 }, (_, i) => 20 + (i % 3))
  const attackingGame = realGame(attackLine, () => attackCp)

  // Partie calme réelle : roque, manœuvres de pièces, aucune pression sur le roi.
  const calmLine = ['Nf3', 'Nf6', 'g3', 'g6', 'Bg2', 'Bg7', 'O-O', 'O-O', 'd3', 'd6', 'Nbd2', 'Nbd7']
  const calmGame = realGame(calmLine, flatCp, 'draw')

  // 1. Les mesures de décision lisent de vraies positions : pression sur le roi.
  const attackFeatures = playerStyle.styleFeatures([attackingGame])
  ok(attackFeatures.pressureRate !== null && attackFeatures.pressureRate > 0.2, 'la dame attaque la zone du roi dans la vraie position')
  const calmFeatures = playerStyle.styleFeatures([calmGame])
  equal(calmFeatures.pressureRate, 0, 'partie calme : aucune pression sur le roi')
  ok(calmFeatures.quietRate !== null && calmFeatures.quietRate > 0.3, 'la partie calme contient des manœuvres de pièces')

  // 2. Partie agressive synthétique : beaucoup d'échecs et de prises, duel réellement volatil.
  const attackSans = ['Qxh5+', 'g6', 'Qxf7+', 'Kxf7', 'Bc4+', 'Nh6', 'Nxg5', 'Rg8', 'Qxh6+', 'Kd8', 'Nxf7+', 'Ke8', 'Nd6+', 'cxd6', 'Qxg7', 'Bxg7', 'Rf1+', 'Ke7', 'Rxg8+', 'Kf8', 'Rf8+', 'Kg7', 'Qh6+', 'Kh8', 'Qh7+']
  const swingCp = (n) => Array.from({ length: n + 1 }, (_, i) => (i % 2 === 0 ? 40 + (i % 4) * 30 : -60 - (i % 3) * 40))
  const makeGame = (sans, cp, result = 'win', drop = 2) => ({
    id: String(Math.random()),
    opponent: 'Adv',
    color: 'white',
    result,
    date: '2026-12-01T00:00:00.000Z',
    url: 'https://www.chess.com/game/y' + Math.random(),
    timeClass: 'rapid',
    moves: sans.filter((_, index) => index % 2 === 0).map((san, i) => ({ ply: i * 2, san })),
    allMoves: sans.map((san, ply) => ({ ply, color: ply % 2 === 0 ? 'white' : 'black', san, dropWinPct: drop })),
    allSans: sans,
    allFens: [],
    allCp: cp,
    errors: [],
  })
  const aggressiveGame = makeGame(attackSans, swingCp(attackSans.length), 'win', 15)
  const aggressive = playerStyle.detectPlayerStyle([attackingGame, aggressiveGame, aggressiveGame, aggressiveGame, calmGame])
  equal(aggressive.sufficient, true, 'cinq parties : profil calculé')
  equal(aggressive.dominant, 'aggressive', 'échecs fréquents + pression sur le roi : agressif')

  // 3. Partie positionnelle : longue, calme, manœuvres silencieuses.
  const quietSans = Array.from({ length: 80 }, (_, i) => (['Nf3', 'Nf6', 'd4', 'd5', 'e3', 'e6', 'Bd3', 'Be7', 'O-O', 'O-O', 'c4', 'c5', 'Nc3', 'Nc6', 'Qc2', 'Qc7', 'Rd1', 'Rd8', 'b3', 'b6'])[i % 20])
  const positionalGame = makeGame(quietSans, Array.from({ length: 81 }, (_, i) => 20 + (i % 3)))
  const positional = playerStyle.detectPlayerStyle([positionalGame, positionalGame, positionalGame, positionalGame, positionalGame])
  equal(positional.dominant, 'positional', 'parties longues et calmes : positionnel')

  // 4. Partie défensive : dominé (-250) puis sauvé ; précision élevée sous pression,
  // plus relâchée ailleurs — le profil d'un joueur qui défend bien sans être solide partout.
  const defensiveCurve = Array.from({ length: 41 }, (_, i) => {
    if (i < 15) return 20 - i * 18
    if (i < 22) return -250 + (i - 15) * 5
    return -215 + (i - 22) * 22
  })
  const defensiveSans = quietSans.slice(0, 40)
  const defensiveGame = makeGame(defensiveSans, defensiveCurve, 'win', 20)
  defensiveGame.allMoves = defensiveSans.map((san, ply) => ({
    ply,
    color: ply % 2 === 0 ? 'white' : 'black',
    san,
    dropWinPct: defensiveCurve[ply] * -1 >= 100 ? 2 : 20,
  }))
  const defensive = playerStyle.detectPlayerStyle([defensiveGame, defensiveGame, defensiveGame, defensiveGame, defensiveGame])
  equal(defensive.dominant, 'defensive', 'dominé puis sauvé avec peu de pertes : défensif')

  // 5. Partie solide : courbe plate, zéro perte de chances de gain, pas de gaffe.
  const solidGame = makeGame(quietSans.slice(0, 50), Array.from({ length: 51 }, (_, i) => 30 + (i % 3)), 'win', 0)
  const solid = playerStyle.detectPlayerStyle([solidGame, solidGame, solidGame, solidGame, solidGame])
  ok(solid.styles.find((s) => s.id === 'solid').score > 55, 'score solide élevé')
  ok(solid.dominant === 'solid' || solid.dominant === 'positional', 'dominant solide ou positionnel sur des parties calmes')

  // 6. Moins de cinq parties : profil muet.
  const few = playerStyle.detectPlayerStyle([attackingGame, attackingGame, attackingGame])
  equal(few.sufficient, false, 'trois parties : profil insuffisant')
  equal(few.dominant, null, 'pas de style dominant sans échantillon')

  // 7. Séparation par couleur : trois parties par couleur suffisent pour un avis par côté.
  const whiteOnly = playerStyle.detectPlayerStyle([attackingGame, attackingGame, attackingGame, attackingGame])
  equal(whiteOnly.byColor.white, 'aggressive', 'côté Blancs : agressif')
  const mixedColors = playerStyle.detectPlayerStyle([
    realGame(attackLine, () => attackCp, 'win', 2, 'white'),
    realGame(attackLine, () => attackCp, 'win', 2, 'white'),
    realGame(attackLine, () => attackCp, 'win', 2, 'white'),
    realGame(calmLine, flatCp, 'draw', 2, 'black'),
    realGame(calmLine, flatCp, 'draw', 2, 'black'),
    realGame(calmLine, flatCp, 'draw', 2, 'black'),
  ])
  equal(mixedColors.byColor.white, 'aggressive', 'par couleur : agressif avec les Blancs')
  ok(mixedColors.byColor.black !== 'aggressive', 'par couleur : pas agressif avec les Noirs')

  // 8. Anciennes parties sans courbe ni fens : les taux de coups survivent.
  const legacy = { ...attackingGame, allCp: undefined, allSans: undefined, allFens: undefined, allMoves: undefined }
  const mixed = playerStyle.detectPlayerStyle([legacy, legacy, legacy, positionalGame, positionalGame])
  ok(mixed.styles.find((s) => s.id === 'aggressive').score !== null, 'les coups seuls suffisent pour un profil partiel')

  console.log(`${checks} assertions passed`)
} finally {
  await server.close()
}
