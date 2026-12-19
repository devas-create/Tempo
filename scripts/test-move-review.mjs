import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { Chess } from 'chess.js'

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
const check = (condition, message) => {
  checks += 1
  assert.ok(condition, message)
}

try {
  const { buildMoveReviews } = await server.ssrLoadModule('/src/analysis/moveReview.ts')
  const chess = new Chess()
  const fens = [chess.fen()]
  const sans = []
  for (const san of ['e4', 'e5', 'Nf3']) {
    chess.move(san)
    sans.push(san)
    fens.push(chess.fen())
  }
  const positions = [
    { cp: 200, turn: 'w', best: 'e2e4', pv: ['e2e4', 'e7e5'], mate: null },
    { cp: 200, turn: 'b', best: 'e7e5', pv: ['e7e5', 'g1f3'], mate: null },
    { cp: 300, turn: 'w', best: 'g1f3', pv: ['g1f3'], mate: null },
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
  check(reviews[1].lossCp > 0, 'la perte doit être calculée du point de vue du camp qui joue, ici les Noirs')
  equal(reviews[1].bestSan, 'e5', 'la meilleure réponse des Noirs doit être affichée correctement')
  equal(reviews[0].category, null, 'un coup qui conserve l’évaluation ne doit pas être une erreur')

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

  const factualGame = (moves) => {
    const board = new Chess()
    const gameFens = [board.fen()]
    const gameSans = []
    for (const san of moves) {
      board.move(san)
      gameSans.push(san)
      gameFens.push(board.fen())
    }
    const gamePositions = gameFens.map((fen) => ({
      cp: 0,
      turn: fen.split(' ')[1],
      mate: null,
    }))
    return buildMoveReviews(gameSans, gameFens, gamePositions)
  }

  const captureReview = factualGame(['e4', 'd5', 'exd5'])
  check(captureReview[2].playedFacts.includes('capturePawn'), 'une prise doit être signalée comme fait observable')

  const castleReview = factualGame(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'O-O'])
  check(castleReview[6].playedFacts.includes('castleKingside'), 'le petit roque doit être détecté')

  const mateReview = factualGame(['f3', 'e5', 'g4', 'Qh4#'])
  check(mateReview[3].playedFacts.includes('mate'), 'un mat réellement joué doit être identifié')

  const enPassantReview = factualGame(['e4', 'a6', 'e5', 'd5', 'exd6'])
  check(enPassantReview[4].playedFacts.includes('enPassant'), 'une prise en passant doit être distinguée d’une prise ordinaire')
  check(enPassantReview[4].playedFacts.includes('capturePawn'), 'une prise en passant doit aussi identifier le pion capturé')

  console.log('Move review: ' + checks + ' assertions passed')
} finally {
  await server.close()
}
