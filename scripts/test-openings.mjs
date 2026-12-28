import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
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
  const { Chess } = await server.ssrLoadModule('chess.js')
  const openings = await server.ssrLoadModule('/src/analysis/openings.ts')
  const { openingBook, detectOpening, buildOpeningReport, OPENING_PLIES } = openings

  // 1. Chaque séquence du livre est une suite de coups légaux.
  for (const entry of openingBook) {
    const game = new Chess()
    for (const san of entry.sans) {
      const move = game.move(san)
      check(!!move, `la séquence ${entry.sans.join(' ')} doit être légale (coup ${san})`)
      if (!move) break
    }
  }

  // 2. Le catalogue ECO complet est embarqué et exploitable hors ligne.
  check(openingBook.length >= 3500, 'le catalogue doit contenir plusieurs milliers de lignes ECO')
  check(new Set(openingBook.map((entry) => entry.eco).filter(Boolean)).size >= 480, 'le catalogue doit couvrir presque tous les codes ECO')
  const amar = detectOpening(['Nh3'])
  equal(amar?.eco, 'A00', 'une ouverture rare du catalogue étendu doit être reconnue')

  // 3. Pas de doublon de séquence.
  const keys = openingBook.map((entry) => entry.sans.join(' '))
  equal(new Set(keys).size, keys.length, 'chaque séquence du livre doit être unique')

  // 3. Correspondance la plus longue gagne.
  const ruy = detectOpening(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4'])
  equal(ruy?.eco, 'C70', 'la variante Morphy de la partie espagnole doit être reconnue après 3...a6')
  const italian = detectOpening(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5'])
  equal(italian?.eco, 'C50', 'la partie italienne doit être distinguée de l’espagnole')
  const italianTransposition = detectOpening(['e4', 'e5', 'Bc4', 'Nc6', 'Nf3'])
  equal(italianTransposition?.eco, 'C50', 'la partie italienne est reconnue après transposition')

  const sicilian = detectOpening(['e4', 'c5', 'Nf3', 'd6'])
  equal(sicilian?.eco, 'B50', 'la sicilienne avec 2...d6 doit recevoir son code ECO plus précis')
  const najdorf = detectOpening(['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6', 'Be2'])
  equal(najdorf?.eco, 'B92', 'la Najdorf avec 6.Be2 reçoit son code ECO précis')
  equal(detectOpening(['h3'])?.eco, 'A00', 'une ouverture rare du catalogue doit être reconnue')
  equal(detectOpening(['not-a-legal-move']), null, 'une séquence SAN invalide ne doit pas être classée')
  equal(detectOpening([]), null, 'une liste vide ne doit pas être classée')

  // 4. Agrégation par ouverture.
  const game = (over = {}) => ({
    id: over.id ?? 'g1',
    opponent: 'Adv',
    color: over.color ?? 'white',
    result: over.result ?? 'win',
    date: '2026-01-01',
    url: '',
    timeClass: 'rapid',
    errors: over.errors ?? [],
    allSans: over.allSans ?? ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3', 'Nf6', 'd3', 'd6'],
  })
  const reports = buildOpeningReport([
    game({ id: 'a', result: 'win', errors: [{ ply: 4, san: 'Bc4', lossCp: 120, category: 'mistake' }] }),
    game({ id: 'b', result: 'loss', errors: [
      { ply: 6, san: 'c3', lossCp: 260, category: 'blunder', bestSan: 'd4' },
      { ply: 8, san: 'd3', lossCp: 60, category: 'inaccuracy' },
    ] }),
    game({ id: 'c', result: 'draw', allSans: ['e4', 'e6', 'd4', 'd5', 'Nc3', 'Nf6'] }),
    game({ id: 'd', result: 'win', allSans: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6', 'O-O', 'Be7'] }),
  ])
  equal(reports.length, 3, 'trois ouvertures distinctes doivent être regroupées')
  const italianReport = reports.find((r) => r.eco === 'C50')
  check(!!italianReport, 'la partie italienne doit apparaître')
  equal(italianReport.games, 2, 'deux parties italiennes')
  equal(italianReport.wins, 1, 'une victoire')
  equal(italianReport.losses, 1, 'une défaite')
  equal(italianReport.draws, 0, 'aucun nul')
  equal(italianReport.errors, 3, 'trois erreurs d’ouverture au total')
  equal(italianReport.blunders, 1, 'une gaffe')
  equal(italianReport.worst.gameId, 'b', 'la pire erreur vient de la partie b (260 cp)')
  equal(italianReport.worst.bestSan, 'd4', 'le meilleur coup proposé est d4')

  const londonVariants = buildOpeningReport([
    game({ id: 'london-d02', allSans: ['d4', 'd5', 'Nf3', 'Nf6', 'Bf4', 'e6'] }),
    game({ id: 'london-a45', allSans: ['d4', 'Nf6', 'Bf4', 'd5'] }),
  ])
  equal(londonVariants.length, 2, 'two different ECO codes with the same display name stay separate')
  equal(new Set(londonVariants.map((report) => report.eco)).size, 2, 'same-named opening families retain their ECO codes')

  // 5. Les erreurs hors fenêtre d'ouverture sont ignorées.
  const late = buildOpeningReport([game({ id: 'late', errors: [{ ply: OPENING_PLIES + 2, san: 'Qg5', lossCp: 400, category: 'blunder' }] })])
  equal(late[0].errors, 0, 'une erreur après le 10ᵉ coup ne compte pas comme erreur d’ouverture')
  equal(late[0].worst, undefined, 'aucune pire erreur d’ouverture')

  // 6. Les parties sans coups identifiables sont ignorées.
  const noMoves = buildOpeningReport([{ id: 'x', opponent: '', color: 'white', result: 'win', date: '', url: '', timeClass: 'rapid', errors: [] }])
  equal(noMoves.length, 0, 'une partie sans coups ne doit pas produire de rapport')

  console.log(`Opening detection checks: ${checks} assertions passed`)
} finally {
  await server.close()
}
