import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { Chess } from 'chess.js'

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
const check = (condition, message) => {
  checks += 1
  assert.ok(condition, message)
}

try {
  const { buildMoveReviews } = await server.ssrLoadModule('/src/analysis/moveReview.ts')
  const { rankMoveErrors, findEvaluationSwings } = await server.ssrLoadModule('/src/analysis/moveReview.ts')
  const { bestMoveHint } = await server.ssrLoadModule('/src/coach.ts')
  const { principalVariationSan } = await server.ssrLoadModule('/src/analysis/moveReview.ts')
  const chess = new Chess()
  const fens = [chess.fen()]
  const sans = []
  for (const san of ['e4', 'e5', 'Nf3']) {
    chess.move(san)
    sans.push(san)
    fens.push(chess.fen())
  }
  const positions = [
    { cp: 200, turn: 'w', best: 'e2e4', pv: ['e2e4', 'e7e5'], mate: null, depth: 12 },
    { cp: 200, turn: 'b', best: 'e7e5', pv: ['e7e5', 'g1f3'], mate: null, depth: 12 },
    { cp: 300, turn: 'w', best: 'g1f3', pv: ['g1f3'], mate: null, depth: 18 },
    { cp: -100, turn: 'b', mate: null },
  ]
  const reviews = buildMoveReviews(sans, fens, positions, 2)

  equal(reviews.length, 3, 'chaque demi-coup doit avoir sa fiche')
  equal(reviews[0].color, 'white', 'le premier coup doit être attribué aux Blancs')
  equal(reviews[1].color, 'black', 'le deuxième coup doit être attribué aux Noirs')
  equal(reviews[2].color, 'white', 'le troisième coup doit être attribué aux Blancs')
  equal(reviews[0].playedUci, 'e2e4', 'le coup réellement joué doit être converti en UCI')
  equal(reviews[0].bestSan, 'e4', 'le meilleur coup doit être converti en SAN')
  equal(reviews[0].bestPv.length, 2, 'la variante doit respecter la limite de stockage')
  equal(reviews[0].bestUci, 'e2e4', 'le meilleur coup légal doit être conservé')
  equal(reviews[0].beforeDepth, 12, 'la profondeur réelle avant le coup doit être conservée')
  equal(reviews[0].afterDepth, 12, 'la profondeur réelle après le coup doit être conservée')
  equal(reviews[1].beforeDepth, 12, 'la profondeur de la position suivante doit être conservée')
  equal(reviews[2].beforeDepth, 18, 'une position ré-analysée doit exposer sa profondeur supérieure')
  check(reviews[1].lossCp > 0, 'la perte doit être calculée du point de vue du camp qui joue, ici les Noirs')
  equal(reviews[1].bestSan, 'e5', 'la meilleure réponse des Noirs doit être affichée correctement')
  equal(reviews[0].category, null, 'un coup qui conserve l’évaluation ne doit pas être une erreur')
  equal(principalVariationSan(fens[0], ['e2e4', 'e7e5', 'g1f3']).join(' '), 'e4 e5 Nf3', 'la variante UCI doit être convertie en SAN en rejouant les coups')
  equal(principalVariationSan(fens[0], ['e2e4', 'e7e5', 'g1f3'], 2).length, 2, 'la longueur de variante doit respecter la limite demandée')
  equal(principalVariationSan(fens[0], ['e2e4', 'a1a8']).join(' '), 'e4', 'la conversion doit s’arrêter au premier coup illégal')
  equal(principalVariationSan(fens[0], undefined).length, 0, 'une variante absente doit produire une liste vide')

  const swingsWhite = findEvaluationSwings([0, 0, 450, 450, -300], 'white', 12, 8)
  equal(swingsWhite.length, 2, 'les bascules significatives doivent être détectées')
  equal(swingsWhite[0].ply, 1, 'les bascules doivent être restituées dans l’ordre de la partie')
  equal(swingsWhite[0].direction, 'positive', 'une amélioration des chances du joueur doit être positive')
  equal(swingsWhite[1].direction, 'negative', 'une dégradation des chances du joueur doit être négative')
  const swingsBlack = findEvaluationSwings([300, -300], 'black', 12, 8)
  equal(swingsBlack[0].direction, 'positive', 'les bascules doivent être orientées du point de vue des Noirs')
  equal(findEvaluationSwings([0, 0, 20], 'white', 12).length, 0, 'les petites variations ne doivent pas devenir des moments clés')
  equal(findEvaluationSwings([0, Number.NaN, 500], 'white', 12).length, 0, 'les évaluations manquantes ne doivent pas créer de bascule')
  equal(findEvaluationSwings([0, 500, -500], 'white', 12, 1).length, 1, 'la limite de moments clés doit être respectée')
  
  const ranked = rankMoveErrors(
    [{ ply: 0, lossCp: 500 }, { ply: 2, lossCp: 300 }],
    [1000, 500, 100, -200],
    'white',
    2,
  )
  equal(ranked[0].ply, 2, 'le classement doit privilégier la perte de chances de gain, pas les centipions bruts')
  const rankedForBlack = rankMoveErrors(
    [{ ply: 0, lossCp: 100 }, { ply: 2, lossCp: 300 }],
    [-1000, -500, -100, 200],
    'black',
    2,
  )
  equal(rankedForBlack[0].ply, 2, 'le classement doit être calculé du point de vue du joueur noir')
  check(bestMoveHint('fr', 'Qh7#').includes('échec et mat'), 'une variante SAN avec # doit expliquer le mat trouvé')
  check(bestMoveHint('en', 'Qxe5').includes('immediate capture'), 'une prise dans la meilleure SAN doit être expliquée comme telle')
  check(bestMoveHint('fr', 'O-O').includes('roque'), 'le roque doit être expliqué sans inventer une menace')
  equal(bestMoveHint('fr', undefined), '', 'sans meilleur coup, ne pas inventer d’explication')

  const blackAdvantage = buildMoveReviews(
    ['e4'],
    [fens[0], fens[1]],
    [
      { cp: -250, turn: 'w', best: 'e2e4', mate: 3 },
      { cp: -250, turn: 'b', mate: 2 },
    ],
  )[0]
  equal(blackAdvantage.color, 'white', 'la couleur du joueur doit provenir du trait')
  equal(blackAdvantage.bestMate, 3, 'le mat annoncé avant le coup doit rester du point de vue du joueur')
  equal(blackAdvantage.afterMate, -2, 'le mat après le coup doit être converti au point de vue du joueur')

  let rejected = false
  try {
    buildMoveReviews(['e4'], [fens[0]], positions)
  } catch {
    rejected = true
  }
  check(rejected, 'des tableaux incohérents doivent être rejetés explicitement')

  console.log('Move review: ' + checks + ' assertions passed')
} finally {
  await server.close()
}
