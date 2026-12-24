// Tests du profil de style du joueur (détection à partir des parties analysées).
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

try {
  const playerStyle = await server.ssrLoadModule('/src/analysis/playerStyle.ts')

  const curve = (values) => values
  const makeGame = (sans, cp, result = 'win', drop = 2) => ({
    id: String(Math.random()),
    opponent: 'Adv',
    color: 'white',
    result,
    date: '2026-12-01T00:00:00.000Z',
    url: 'https://www.chess.com/game/x' + Math.random(),
    timeClass: 'rapid',
    moves: sans.filter((_, index) => index % 2 === 0).map((san, i) => ({ ply: i * 2, san })),
    allMoves: sans.map((san, ply) => ({ ply, color: ply % 2 === 0 ? 'white' : 'black', san, dropWinPct: drop })),
    allSans: sans,
    allFens: [],
    allCp: cp,
    errors: [],
  })
  const flat = (n, cp) => curve(Array.from({ length: n + 1 }, (_, i) => cp + (i % 3)))

  // Partie agressive : beaucoup d'échecs et de prises.
  const attackSans = ['Qxh5+', 'g6', 'Qxf7+', 'Kxf7', 'Bc4+', 'Nh6', 'Nxg5', 'Rg8', 'Qxh6+', 'Kd8', 'Nxf7+', 'Ke8', 'Nd6+', 'cxd6', 'Qxg7', 'Bxg7', 'Rf1+', 'Ke7', 'Rxg8+', 'Kf8', 'Rf8+', 'Kg7', 'Qh6+', 'Kh8', 'Qh7+']
  const aggressiveGame = makeGame(attackSans, curve([20, 60, 100, 60, 120, 80, 160, 120, 200, 160, 240, 200, 280, 240, 320, 280, 360, 320, 400, 360, 440, 400, 480, 440, 520, 560]))

  // Partie positionnelle : longue, calme, courbe plate.
  const quietSans = Array.from({ length: 80 }, (_, i) => (['Nf3', 'Nf6', 'd4', 'd5', 'e3', 'e6', 'Bd3', 'Be7', 'O-O', 'O-O', 'c4', 'c5', 'Nc3', 'Nc6', 'Qc2', 'Qc7', 'Rd1', 'Rd8', 'b3', 'b6'])[i % 20])
  const positionalGame = makeGame(quietSans, flat(80, 20))

  // Partie défensive : dominé (-250) puis victoire, peu d'échecs, partie courte.
  const defensiveCurve = Array.from({ length: 41 }, (_, i) => {
    if (i < 15) return 20 - i * 18
    if (i < 22) return -250 + (i - 15) * 5
    return -215 + (i - 22) * 22
  })
  const defensiveGame = makeGame(quietSans.slice(0, 40), defensiveCurve, 'win')

  // Partie solide : courbe plate, aucune perte de chances de gain.
  const solidGame = makeGame(quietSans.slice(0, 50), flat(50, 30), 'win', 0)

  // 1. Moins de cinq parties : profil volontairement muet.
  const few = playerStyle.detectPlayerStyle([aggressiveGame, aggressiveGame, aggressiveGame])
  equal(few.sufficient, false, 'trois parties : profil insuffisant')
  equal(few.dominant, null, 'pas de style dominant sans échantillon')

  // 2. Profil agressif : le style agressif arrive en tête.
  const aggressive = playerStyle.detectPlayerStyle([aggressiveGame, aggressiveGame, aggressiveGame, positionalGame, positionalGame])
  equal(aggressive.sufficient, true, 'cinq parties : profil calculé')
  equal(aggressive.styles.find((s) => s.id === 'aggressive').score > 60, true, 'score agressif élevé')
  equal(aggressive.dominant, 'aggressive', 'le style dominant est agressif')

  // 3. Profil positionnel : parties longues et calmes.
  const positional = playerStyle.detectPlayerStyle([positionalGame, positionalGame, positionalGame, positionalGame, positionalGame])
  equal(positional.dominant, 'positional', 'le style dominant est positionnel')

  // 4. Profil défensif : remontées après une position perdue, peu d'échecs.
  const defensive = playerStyle.detectPlayerStyle([defensiveGame, defensiveGame, defensiveGame, defensiveGame, defensiveGame])
  equal(defensive.dominant, 'defensive', 'le style dominant est défensif')

  // 5. Profil solide : courbe plate et zéro perte de chances de gain.
  const solid = playerStyle.detectPlayerStyle([solidGame, solidGame, solidGame, solidGame, solidGame])
  equal(solid.styles.find((s) => s.id === 'solid').score > 55, true, 'score solide élevé')
  equal(solid.dominant === 'solid' || solid.dominant === 'positional', true, 'dominant solide ou positionnel sur des parties calmes')

  // 6. Parties anciennes sans courbe : les taux de coups restent exploitables.
  const legacy = { ...aggressiveGame, allCp: undefined, allSans: undefined, allMoves: undefined }
  const mixed = playerStyle.detectPlayerStyle([legacy, legacy, positionalGame, positionalGame, positionalGame])
  equal(mixed.styles.find((s) => s.id === 'aggressive').score !== null, true, 'les taux de coups survivent sans courbe')

  console.log(`${checks} assertions passed`)
} finally {
  await server.close()
}
