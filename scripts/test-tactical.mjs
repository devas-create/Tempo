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
  const patterns = await server.ssrLoadModule('/src/analysis/tacticalPatterns.ts')
  const themes = await server.ssrLoadModule('/src/analysis/tacticalThemes.ts')
  const pins = await server.ssrLoadModule('/src/analysis/tacticalPins.ts')
  const diagnostics = await server.ssrLoadModule('/src/analysis/skillDiagnostics.ts')

  // 1. Validation UCI et robustesse des positions.
  const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
  check(patterns.playUci(start, 'e2e4'), 'un coup légal doit être accepté')
  equal(patterns.playUci(start, 'e2e4extra'), null, 'un suffixe UCI doit être refusé')
  equal(patterns.playUci(start, 'e2e'), null, 'un UCI tronqué doit être refusé')
  equal(patterns.playUci(start, 'e2e5'), null, 'un déplacement illégal doit être refusé')
  equal(patterns.playUci('FEN invalide', 'e2e4'), null, 'une FEN invalide doit être refusée')
  equal(patterns.playUci(start, 'e7e8k'), null, 'un suffixe de promotion invalide doit être refusé')

  // Coups spéciaux : roque, prise en passant et variantes de promotion.
  const promotionPosition = '4k3/P7/8/8/8/8/8/4K3 w - - 0 1'
  const castlingPosition = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1'
  check(patterns.playUci(castlingPosition, 'e1g1'), 'le roque légal doit être accepté')
  const enPassantPosition = '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1'
  check(patterns.playUci(enPassantPosition, 'e5d6'), 'la prise en passant légale doit être acceptée')
  equal(patterns.playUci(start, 'e2e2'), null, 'un coup sans déplacement doit être refusé')
  for (const promotion of ['q', 'r', 'b', 'n']) {
    equal(patterns.detectPromotionAfterMove(promotionPosition, 'a7a8' + promotion), true, 'la promotion ' + promotion + ' doit être reconnue')
  }
  const rookMovePosition = '4k3/8/8/8/8/8/8/4K2R w - - 0 1'
  equal(patterns.detectPromotionAfterMove(rookMovePosition, 'h1h2q'), false, 'une pièce non pion ne doit jamais être classée comme promotion')

  // 2. Mat : positif, faux positif et coup illégal.
  const foolsMateBefore = 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq g3 0 2'
  equal(patterns.detectMateAfterMove(foolsMateBefore, 'd8h4'), true, 'le mat du berger inversé doit être reconnu')
  const nonMateCheckPosition = '4k3/8/8/8/8/8/8/K3R3 w - - 0 1'
  equal(patterns.detectMateAfterMove(nonMateCheckPosition, 'e1e2'), false, 'un échec qui laisse des cases de fuite ne doit pas être classé mat')
  equal(patterns.detectMateAfterMove(foolsMateBefore, 'd8h4x'), false, 'un coup mal formé ne doit pas produire de mat')

  // 3. Promotion : positive, absence de promotion et promotion illégale.
  equal(patterns.detectPromotionAfterMove(promotionPosition, 'a7a8q'), true, 'une promotion légale doit être reconnue')
  equal(patterns.detectPromotionAfterMove(promotionPosition, 'a7a8'), false, 'une promotion sans suffixe doit être rejetée')
  equal(patterns.detectPromotionAfterMove(promotionPosition, 'a7a8k'), false, 'un suffixe de promotion invalide doit être rejeté')
  equal(patterns.detectPromotionAfterMove(start, 'e2e4'), false, 'un coup ordinaire ne doit pas être une promotion')

  // Une pièce attaquée par deux tours et défendue par une seule tour n'est pas sûre :
  // après une prise et une reprise, la seconde tour gagne le défenseur.
  const overloadedDefense = new (await import('chess.js')).Chess('k2r4/8/8/8/r2N3R/8/8/7K b - - 0 1')
  equal(patterns.isSafe(overloadedDefense, 'd4', 'w'), false, 'deux attaquants contre un défenseur ne doivent pas être considérés comme sûrs')

  // 4. Fourchette : cavalier d5 attaque le roi b6 et la dame e7.
  const forkPosition = '8/4q3/1k6/8/8/2N5/8/K7 w - - 0 1'
  const fork = themes.detectForkAfterMove(forkPosition, 'c3d5')
  check(fork, 'la fourchette doit être détectée')
  check(fork.targets.includes('b6'), 'le roi doit être une cible de la fourchette')
  check(fork.targets.includes('e7'), 'la dame doit être une cible de la fourchette')
  equal(themes.detectForkAfterMove(forkPosition, 'c3b5'), null, 'un coup sans double attaque ne doit pas être une fourchette')
  const unsafeForkPosition = '8/4q3/1k2p3/8/8/2N5/8/K7 w - - 0 1'
  equal(themes.detectForkAfterMove(unsafeForkPosition, 'c3d5'), null, 'une fourchette dont la pièce attaquante peut être prise doit être rejetée')
  equal(themes.detectForkAfterMove(forkPosition, 'c3d5extra'), null, 'un coup mal formé ne doit pas être une fourchette')

  // 5. Double échec : le cavalier découvre la tour et donne lui-même échec.
  const doubleCheckPosition = '4k3/8/8/8/4N3/8/8/K3R3 w - - 0 1'
  const doubleCheck = themes.detectDoubleCheckAfterMove(doubleCheckPosition, 'e4f6')
  check(doubleCheck, 'le double échec doit être détecté')
  check(doubleCheck.attackers.length >= 2, 'le double échec doit avoir au moins deux attaquants')
  equal(themes.detectDoubleCheckAfterMove(doubleCheckPosition, 'e4d2'), null, 'un coup sans double échec ne doit pas être classé double échec')

  // 6. Clouage absolu, clouage relatif et absence de clouage.
  const absolutePinPosition = '4k3/8/2n5/8/2B5/8/8/4K3 w - - 0 1'
  const absolutePin = pins.detectPinsAfterMove(absolutePinPosition, 'c4b5')
  check(absolutePin.some((item) => item.pinner === 'b5' && item.pinned === 'c6' && item.target === 'e8' && item.pinType === 'absolute'), 'le clouage absolu doit être reconnu')
  const relativePinPosition = '4q2k/8/2n5/8/2B5/8/8/K7 w - - 0 1'
  const relativePin = pins.detectPinsAfterMove(relativePinPosition, 'c4b5')
  check(relativePin.some((item) => item.pinner === 'b5' && item.pinned === 'c6' && item.target === 'e8' && item.pinType === 'relative'), 'le clouage relatif doit être reconnu')
  equal(pins.detectPinsAfterMove(absolutePinPosition, 'c4b5extra').length, 0, 'un coup mal formé ne doit pas créer de clouage')
  equal(pins.detectPinsAfterMove(absolutePinPosition, 'c4d5').length, 0, 'un coup qui ne crée pas de ligne ne doit pas créer le clouage attendu')

  // 7. Attaque à la découverte : la tour a1 révèle une attaque sur la dame a8.
  const discoveredPosition = 'q3k3/8/8/8/8/8/N7/R3K3 w - - 0 1'
  const discovered = patterns.detectDiscoveredAttackAfterMove(discoveredPosition, 'a2b4')
  check(discovered, 'l’attaque à la découverte doit être détectée')
  check(discovered.targets.includes('a8'), 'la dame a8 doit être la cible révélée')
  const noDiscoveredLinePosition = 'q3k3/8/8/8/8/8/N7/4K3 w - - 0 1'
  equal(patterns.detectDiscoveredAttackAfterMove(noDiscoveredLinePosition, 'a2c3'), null, 'sans pièce glissante derrière le cavalier, aucune attaque à la découverte ne doit être signalée')
  equal(patterns.detectDiscoveredAttackAfterMove(discoveredPosition, 'a2b4extra'), null, 'un coup mal formé ne doit pas déclencher le détecteur')

  // 8. Enfilade : la tour donne échec au roi et attaque la dame derrière lui.
  const skewerPosition = '7K/8/8/8/8/8/R7/4k1q1 w - - 0 1'
  const skewer = patterns.detectSkewerAfterMove(skewerPosition, 'a2a1')
  check(skewer, 'l’enfilade doit être détectée')
  equal(skewer.front, 'e1', 'le roi doit être la première cible de l’enfilade')
  equal(skewer.back, 'g1', 'la dame doit être derrière le roi')
  equal(patterns.detectSkewerAfterMove(skewerPosition, 'a2b2'), null, 'un coup sans alignement ne doit pas être une enfilade')
  const unsafeSkewerPosition = '7K/8/8/8/8/8/R1n5/4k1q1 w - - 0 1'
  equal(patterns.detectSkewerAfterMove(unsafeSkewerPosition, 'a2a1'), null, 'une enfilade portée par une pièce attaquée doit être rejetée')
  // Position réelle (puzzle Lichess xNn4l) : Bf4+ échec au roi e5, la tour b8 derrière
  // lui est défendue par la tour b7 — l'enfilade par échec reste un candidat valide.
  const defendedBackSkewer = '1r6/1r6/4p2P/4k3/4p2R/2K1B1P1/5P2/8 w - - 5 50'
  const defendedBack = patterns.detectSkewerAfterMove(defendedBackSkewer, 'e3f4')
  check(defendedBack, 'l’enfilade par échec reste détectée même si la pièce arrière est défendue')
  equal(defendedBack.front, 'e5', 'le roi forcé de bouger doit être la première cible')
  equal(defendedBack.back, 'b8', 'la tour derrière le roi doit être la seconde cible')

  // 9. Pièce nouvellement exposée : signal géométrique testé séparément des diagnostics.
  const exposedPosition = '4r2k/8/8/8/8/8/4B3/K3R3 w - - 0 1'
  const exposed = themes.detectNewlyHangingPiecesAfterMove(exposedPosition, 'e2f3')
  check(exposed?.exposed.includes('e1'), 'la tour e1 libérée sur la colonne doit être signalée comme exposée')
  const safePosition = 'k7/8/8/8/8/8/4R3/4K3 w - - 0 1'
  equal(themes.detectNewlyHangingPiecesAfterMove(safePosition, 'e2f2'), null, 'un déplacement sans pièce alliée exposée ne doit rien signaler')

  // 10. Les diagnostics « manqués » exigent une PV présente, alignée et entièrement légale.
  // La meilleure suite c3-d5 crée une fourchette ; le coup joué a1-b1 ne la crée pas.
  const diagnosticFen = forkPosition
  const validPv = ['c3d5', 'b6a6', 'd5e7'] // fourchette, puis la dame tombe
  const makeGame = (id, playedUci, bestPv = validPv, bestUci = 'c3d5') => ({
    id,
    opponent: 'test',
    color: 'white',
    result: 'loss',
    date: '2026-01-01',
    url: '',
    timeClass: 'rapid',
    errors: [],
    moves: [{
      ply: 1,
      san: 'Kb1',
      beforeCp: 500,
      afterCp: -500,
      fen: diagnosticFen,
      bestUci,
      bestPv,
      playedUci,
    }],
  })
  const getForkDiagnostic = (games) => diagnostics.detectSkillDiagnostics(games).find((item) => item.themeId === 'fork')

  equal(getForkDiagnostic([makeGame('valid', 'a1b1')]).gamesObserved, 1, 'une partie avec données utilisables compte comme analysée même si elle ne présente qu’un seul motif')
  const noPattern = makeGame('no-pattern', 'a1b1', ['a1b1', 'b6a6'], 'a1b1')
  equal(getForkDiagnostic([noPattern]).gamesObserved, 1, 'une partie analysée sans motif détecté reste dans la couverture')
  equal(getForkDiagnostic([{ ...makeGame('no-data', 'a1b1'), moves: [] }]).gamesObserved, 0, 'une partie sans décision exploitable ne gonfle pas la couverture')
  equal(getForkDiagnostic([makeGame('illegal-best', 'a1b1', validPv, 'c3c8')]).gamesObserved, 0,
    'un meilleur coup illégal ne doit pas compter dans la couverture')
  equal(getForkDiagnostic([makeGame('illegal-played', 'a1b8')]).gamesObserved, 0,
    'un coup joué illégal ne doit pas compter dans la couverture')
  const resultChanged = { ...makeGame('result-changed', 'a1b1'), result: 'win' }
  equal(getForkDiagnostic([resultChanged]).missed, 1, 'le résultat final ne modifie pas les occasions détectées')
  equal(getForkDiagnostic([makeGame('valid', 'a1b1')]).missed, 1, 'une PV légale et alignée doit permettre de compter une occasion manquée')
  equal(getForkDiagnostic([makeGame('missing', 'a1b1', null)]).missed, 0, 'une PV absente ne doit jamais compter comme occasion manquée')
  equal(getForkDiagnostic([makeGame('wrong-first', 'a1b1', ['a1b1', 'b6a6'])]).missed, 0, 'une PV qui ne commence pas par le meilleur coup doit être rejetée')
  equal(getForkDiagnostic([makeGame('illegal-reply', 'a1b1', ['c3d5', 'b6c7'])]).missed, 0, 'une PV contenant une réponse illégale doit être rejetée')
  equal(getForkDiagnostic([makeGame('malformed-pv', 'a1b1', ['c3d5', 'b6a6extra'])]).missed, 0, 'une PV mal formée doit être rejetée')
  equal(getForkDiagnostic([makeGame('played-found', 'c3d5')]).found, 1, 'un motif réellement joué doit être compté comme trouvé')
  equal(getForkDiagnostic([makeGame('played-without-pv', 'c3d5', null)]).found, 0, 'sans variante, rien ne prouve que le motif aboutit')
  equal(getForkDiagnostic([makeGame('unproven', 'a1b1', ['c3d5', 'b6a6'])]).missed, 0, 'une forme de fourchette que la variante n’exploite pas n’est pas une occasion manquée')
  const lowCostGame = makeGame('low-cost', 'a1b1')
  lowCostGame.moves[0].beforeCp = 20
  lowCostGame.moves[0].afterCp = 15
  equal(getForkDiagnostic([lowCostGame]).missed, 0, 'une occasion proposée par Stockfish sans perte significative ne doit pas être comptée comme manquée')

  // 11. Seuils de preuve : trois parties distinctes pour une récurrence.
  equal(getForkDiagnostic([makeGame('miss-1', 'a1b1'), makeGame('miss-2', 'a1b1')]).evidence, 'insufficient', 'deux occasions dans deux parties ne suffisent pas à qualifier le signal')
  const threeMisses = [makeGame('miss-a', 'a1b1'), makeGame('miss-b', 'a1b1'), makeGame('miss-c', 'a1b1')]
  equal(getForkDiagnostic(threeMisses).evidence, 'insufficient', 'trois occasions seules restent un échantillon trop faible')
  const recurringGames = [...threeMisses, ...Array.from({ length: 5 }, (_, index) => makeGame('found-recur-' + index, 'c3d5'))]
  equal(getForkDiagnostic(recurringGames).evidence, 'recurring', 'huit occasions sur huit parties, dont trois manquées dans trois parties, constituent un signal récurrent')
  equal(getForkDiagnostic(recurringGames).gamesWithOpportunities, 8, 'les parties avec au moins une occasion sont comptées séparément de la couverture globale')
  equal(getForkDiagnostic([makeGame('miss-only', 'a1b1')]).evidence, 'insufficient', 'un signal isolé sur une seule partie doit rester insuffisant')
  const lowRateGames = [
    makeGame('miss-low-a', 'a1b1'),
    makeGame('miss-low-b', 'a1b1'),
    makeGame('miss-low-c', 'a1b1'),
    ...Array.from({ length: 10 }, (_, index) => makeGame('found-' + index, 'c3d5')),
  ]
  equal(getForkDiagnostic(lowRateGames).evidence, 'isolated', 'un taux d’occasions manquées inférieur à 25 % ne doit pas être récurrent')
  const boundaryRateGames = [
    makeGame('miss-boundary-a', 'a1b1'),
    makeGame('miss-boundary-b', 'a1b1'),
    makeGame('miss-boundary-c', 'a1b1'),
    ...Array.from({ length: 9 }, (_, index) => makeGame('found-boundary-' + index, 'c3d5')),
  ]
  equal(getForkDiagnostic(boundaryRateGames).missedRate, 0.25, 'le taux de 25 % doit être calculé précisément')
  equal(getForkDiagnostic(boundaryRateGames).evidence, 'recurring', 'un taux exactement égal à 25 % doit satisfaire le seuil de récurrence')
  equal(getForkDiagnostic(threeMisses).missedRate, 1, 'le taux doit être calculé sur les occasions observées')
  equal(diagnostics.detectSkillDiagnostics([makeGame('hanging-excluded', 'a1b1')]).find((item) => item.themeId === 'hanging-piece').opportunities, 0, 'le signal géométrique pièce en prise reste exclu des statistiques')

  // 12. Vérifie le passage complet des motifs jusqu'aux diagnostics, pas seulement les détecteurs isolés.
  const diagnosticGame = ({ id, fen, bestUci, playedUci, color = 'white', bestPv = [bestUci] }) => ({
    id,
    opponent: 'test',
    color,
    result: 'loss',
    date: '2026-01-01',
    url: '',
    timeClass: 'rapid',
    errors: [],
    moves: [{
      ply: 1,
      san: 'test',
      beforeCp: color === 'white' ? 500 : -500,
      afterCp: color === 'white' ? -500 : 500,
      fen,
      bestUci,
      bestPv,
      playedUci,
    }],
  })
  const assertMissedTheme = (themeId, game, label) => {
    const item = diagnostics.detectSkillDiagnostics([game]).find((entry) => entry.themeId === themeId)
    equal(item.missed, 1, label + ' doit traverser le pipeline de diagnostic avec une PV légale')
    equal(item.evidence, 'insufficient', label + ' sur une seule partie doit rester insuffisant')
  }

  assertMissedTheme('mate', diagnosticGame({
    id: 'diag-mate',
    fen: foolsMateBefore,
    bestUci: 'd8h4',
    playedUci: 'b8c6',
    color: 'black',
  }), 'le mat')
  assertMissedTheme('promotion', diagnosticGame({
    id: 'diag-promotion',
    fen: promotionPosition,
    bestUci: 'a7a8q',
    bestPv: ['a7a8q', 'e8e7'],
    playedUci: 'e1d1',
  }), 'la promotion')
  assertMissedTheme('double-check', diagnosticGame({
    id: 'diag-double-check',
    fen: '4k3/3q4/8/8/4N3/8/8/K3R3 w - - 0 1',
    bestUci: 'e4f6',
    bestPv: ['e4f6', 'e8d8', 'f6d7'],
    playedUci: 'e4d2',
  }), 'le double échec')
  assertMissedTheme('pin', diagnosticGame({
    id: 'diag-pin',
    fen: absolutePinPosition,
    bestUci: 'c4b5',
    bestPv: ['c4b5', 'e8d8', 'b5c6'],
    playedUci: 'c4d5',
  }), 'le clouage')
  assertMissedTheme('discovered-attack', diagnosticGame({
    id: 'diag-discovered',
    fen: discoveredPosition,
    bestUci: 'a2b4',
    bestPv: ['a2b4', 'e8d7', 'a1a8'],
    playedUci: 'e1d1',
  }), 'l’attaque à la découverte')
  assertMissedTheme('skewer', diagnosticGame({
    id: 'diag-skewer',
    fen: skewerPosition,
    bestUci: 'a2a1',
    bestPv: ['a2a1', 'e1e2', 'a1g1'],
    playedUci: 'a2b2',
  }), 'l’enfilade')

  // 13. Motifs lus dans la ligne de Stockfish : mats en N coups et sacrifices.
  const line = await server.ssrLoadModule('/src/analysis/linePatterns.ts')
  const sacPosition = 'r3k2r/5ppp/8/6N1/8/8/8/4K3 w - - 0 1'
  const sacPv = ['g5f7', 'e8f7', 'e1d2', 'a8a2']
  const sacrifice = line.detectSacrificeInLine(sacPosition, sacPv)
  check(sacrifice, 'un cavalier offert pour un pion, sans reprise, est un sacrifice')
  equal(sacrifice.invested, 2, 'le matériel investi doit être de 2 points (cavalier 3 - pion 1)')
  equal(sacrifice.square, 'f7', 'la case du sacrifice doit être celle où la pièce est prise')
  const exchangePosition = '4k3/8/3p4/4p3/3P4/8/8/4K3 w - - 0 1'
  equal(line.detectSacrificeInLine(exchangePosition, ['d4e5', 'd6e5', 'e1d1']), null, 'un échange de pions n’est pas un sacrifice')
  equal(line.detectSacrificeInLine(sacPosition, ['g5f7', 'e8f7']), null, 'une ligne de moins de 3 demi-coups ne suffit pas à conclure')
  equal(line.detectSacrificeInLine(sacPosition, undefined), null, 'sans variante, aucun sacrifice ne peut être affirmé')
  equal(line.detectSacrificeInLine(sacPosition, ['g5f7', 'e8f7', 'zz', 'a8a2']), null, 'une variante illégale ne doit rien produire')
  equal(line.detectSacrificeInLine(sacPosition, ['e1d2', 'e8f7', 'g5f7', 'a8a2'], 'g5f7'), null, 'une PV qui ne commence pas par le meilleur coup annoncé ne doit pas produire de sacrifice')
  equal(line.detectSacrificeInLine(sacPosition, ['g5f7', 'e8f7', 'e1d2', 'a8a2', 'zz'], 'g5f7'), null, 'une PV illégale après les premiers demi-coups doit être rejetée')
  equal(line.detectSacrificeInLine(sacPosition, ['g5f7', 'e8f7', 'e1d2', 'a8a2'], 'e1d2'), null, 'le premier coup de la PV doit correspondre au meilleur coup annoncé')
  equal(line.detectSacrificeInLine(sacPosition, sacPv, 'g5f7', true), null, 'une PV tronquée ne doit pas suffire à affirmer un sacrifice sans mat')

  const lineGame = ({ id = 'line', fen, bestUci, playedUci, bestPv = [bestUci], bestMate = null, afterMate = null, costly = true, color = 'white' }) => ({
    id,
    opponent: 'test',
    color,
    result: 'loss',
    date: '2026-01-01',
    url: '',
    timeClass: 'rapid',
    errors: [],
    moves: [{
      ply: 1,
      san: 'test',
      beforeCp: color === 'white' ? 500 : -500,
      afterCp: (color === 'white' ? 1 : -1) * (costly ? -500 : 480),
      fen,
      bestUci,
      bestPv,
      playedUci,
      bestMate,
      afterMate,
    }],
  })
  const themeOf = (themeId, game) => diagnostics.detectSkillDiagnostics([game]).find((item) => item.themeId === themeId)
  const quiet = '4k3/8/8/8/8/8/R7/4K3 w - - 0 1'

  const mateMissed = themeOf('mate', lineGame({ fen: quiet, bestUci: 'a2a8', playedUci: 'e1d1', bestMate: 3, afterMate: null }))
  equal(mateMissed.missed, 1, 'un mat en 3 lâché et coûteux doit être manqué')
  equal(mateMissed.found, 0, 'un mat lâché ne doit pas être compté comme trouvé')
  const mateKept = themeOf('mate', lineGame({ fen: quiet, bestUci: 'a2a8', playedUci: 'e1d1', bestMate: 3, afterMate: 2 }))
  equal(mateKept.found, 1, 'garder un mat forcé (même par un autre coup) compte comme trouvé')
  equal(mateKept.missed, 0, 'un mat gardé n’est pas manqué')
  const mateDelivered = themeOf('mate', lineGame({ fen: quiet, bestUci: 'a2a8', playedUci: 'a2a8', bestMate: 1, afterMate: 0 }))
  equal(mateDelivered.found, 1, 'donner mat (afterMate = 0) compte comme trouvé')
  const mateCheap = themeOf('mate', lineGame({ fen: quiet, bestUci: 'a2a8', playedUci: 'e1d1', bestMate: 3, afterMate: null, costly: false }))
  equal(mateCheap.opportunities, 0, 'un mat lâché sans perte significative n’est pas une occasion manquée')
  const noMate = themeOf('mate', lineGame({ fen: quiet, bestUci: 'a2a8', playedUci: 'e1d1', bestMate: null }))
  equal(noMate.opportunities, 0, 'sans mat annoncé par Stockfish, aucune occasion de mat')
  const mateBlack = themeOf('mate', lineGame({ fen: quiet, bestUci: 'a2a8', playedUci: 'e1d1', bestMate: 2, afterMate: null, color: 'black' }))
  equal(mateBlack.missed, 1, 'le mat manqué se compte aussi avec les Noirs')

  const sacrificeWithoutLine = lineGame({ fen: sacPosition, bestUci: 'g5f7', playedUci: 'g5f7', bestPv: sacPv })
  delete sacrificeWithoutLine.moves[0].bestMate
  equal(themeOf('sacrifice', sacrificeWithoutLine).gamesObserved, 0,
    'une partie sans métadonnées de ligne ne doit pas compter dans la couverture sacrifice')
  const sacrificeWithLine = lineGame({ fen: sacPosition, bestUci: 'g5f7', playedUci: 'g5f7', bestPv: sacPv, bestMate: null })
  equal(themeOf('sacrifice', sacrificeWithLine).gamesObserved, 1,
    'une partie avec PV et métadonnées de ligne doit compter dans la couverture sacrifice')
  const sacrificeWithBrokenPv = lineGame({ fen: sacPosition, bestUci: 'g5f7', playedUci: 'g5f7', bestPv: ['g5f7', 'e8f7', 'zz'], bestMate: null })
  equal(themeOf('sacrifice', sacrificeWithBrokenPv).gamesObserved, 0,
    'une PV sacrifice illégale ne doit pas compter dans la couverture')
  const sacFound = themeOf('sacrifice', lineGame({ fen: sacPosition, bestUci: 'g5f7', playedUci: 'g5f7', bestPv: sacPv }))
  equal(sacFound.found, 1, 'jouer le sacrifice de Stockfish doit être compté')
  const sacMissed = themeOf('sacrifice', lineGame({ fen: sacPosition, bestUci: 'g5f7', playedUci: 'e1d1', bestPv: sacPv }))
  equal(sacMissed.missed, 1, 'ignorer un sacrifice coûteux doit être compté comme manqué')
  const sacCheap = themeOf('sacrifice', lineGame({ fen: sacPosition, bestUci: 'g5f7', playedUci: 'e1d1', bestPv: sacPv, costly: false }))
  equal(sacCheap.opportunities, 0, 'ignorer un sacrifice sans perte significative n’est pas une faiblesse')
  const sacLegacy = themeOf('sacrifice', diagnosticGame({ id: 'legacy-sac', fen: sacPosition, bestUci: 'g5f7', playedUci: 'e1d1' }))
  equal(sacLegacy.opportunities, 0, 'une ancienne analyse (sans données de ligne) ne produit aucun sacrifice')
  const legacyMate = themeOf('mate', diagnosticGame({ id: 'legacy-mate', fen: foolsMateBefore, bestUci: 'd8h4', playedUci: 'b8c6', color: 'black' }))
  equal(legacyMate.missed, 1, 'une ancienne analyse garde la détection géométrique du mat en 1')

  // Un motif créé par un coup qui coûte cher ne compte pas comme « trouvé ».
  const forkFen = '3r3k/8/8/4N3/8/8/8/4K3 w - - 0 1'
  const forkPv = ['e5f7', 'h8g8', 'f7d8']
  const forkGame = (afterCp, bestUci) => ({
    id: 'fork-' + afterCp + bestUci, color: 'white', date: '2026-01-01', errors: [],
    moves: [{ ply: 0, san: 'Nf7+', fen: forkFen, playedUci: 'e5f7', bestUci, bestPv: bestUci === 'e5f7' ? forkPv : [bestUci], beforeCp: 300, afterCp }],
  })
  const forkFound = (g) => diagnostics.detectSkillDiagnostics([g]).find((d) => d.themeId === 'fork').found
  check(themes.detectForkAfterMove(forkFen, 'e5f7'), 'la position de test doit contenir une fourchette')
  equal(forkFound(forkGame(300, 'e5f8')), 0, 'un meilleur coup illégal ne doit jamais produire de motif trouvé')
  const illegalPlayedFork = forkGame(300, 'e5f7')
  illegalPlayedFork.moves[0].playedUci = 'e5f8'
  equal(forkFound(illegalPlayedFork), 0, 'un coup joué illégal ne doit jamais produire de motif trouvé')
  equal(diagnostics.detectSkillDiagnostics([illegalPlayedFork]).find((d) => d.themeId === 'fork').missed, 0,
    'un coup joué illégal ne doit jamais produire de motif manqué')
  equal(forkFound(forkGame(300, 'e5f7')), 1, 'le coup de Stockfish compte comme trouvé')
  equal(forkFound(forkGame(280, 'e1e2')), 0, 'sans la variante du coup joué, on ne sait pas ce qu’il obtient')
  equal(forkFound(forkGame(-500, 'e1e2')), 0, 'une fourchette perdante ne compte pas')
  equal(themes.detectTacticalThemes([forkGame(-500, 'e1e2')]).found, 0, 'même règle pour le rapport des fourchettes')

  // Fourchette manquée : comptée seulement si elle était nécessaire.
  const forkMissed = (second) => {
    const g = forkGame(-500, 'e5f7')
    Object.assign(g.moves[0], { san: 'Ke2', playedUci: 'e1e2', bestPv: forkPv, ...second })
    return diagnostics.detectSkillDiagnostics([g]).find((d) => d.themeId === 'fork').missed
  }
  equal(forkMissed({}), 1, 'sans 2e ligne, comportement inchangé')
  equal(forkMissed({ secondUci: 'e1d2', secondGapWp: 30 }), 1, 'un seul bon coup : occasion manquée')
  equal(forkMissed({ secondUci: 'e1d2', secondGapWp: 2 }), 0, 'un autre coup valait autant : pas une fourchette manquée')

  // Fourchette au 2e coup d'une ligne forçante : échec d'abord, fourchette ensuite.
  const comboFen = '3r2k1/8/8/4N3/8/8/8/R3K3 w - - 0 1'
  const comboMissed = (first, reply) => {
    const g = forkGame(-500, first)
    Object.assign(g.moves[0], { fen: comboFen, san: 'Kf1', playedUci: 'e1f1', bestPv: [first, reply, 'e5f7', 'h8g8', 'f7d8'] })
    return diagnostics.detectSkillDiagnostics([g]).find((d) => d.themeId === 'fork').missed
  }
  check(themes.detectForkAfterMove('3r3k/8/8/4N3/8/8/8/R3K3 w - - 0 1', 'e5f7'), 'la suite doit contenir une fourchette')
  equal(comboMissed('a1a8', 'g8h8'), 0, 'ligne illégale ou incohérente : rien compté')
  const lineMissed = (fen, bestPv) => {
    const g = forkGame(-500, bestPv[0])
    Object.assign(g.moves[0], { fen, san: 'Kf1', playedUci: 'e1f1', bestPv })
    return diagnostics.detectSkillDiagnostics([g]).find((d) => d.themeId === 'fork').missed
  }
  equal(lineMissed('br1r3k/8/8/4N3/8/8/8/R3K3 w - - 0 1', ['a1a8', 'b8a8', 'e5f7', 'h8g8', 'f7d8']), 1, 'prise puis fourchette : occasion manquée')
  equal(lineMissed('1r1r3k/8/8/4N3/8/8/8/R3K3 w - - 0 1', ['a1a2', 'b8a8', 'e5f7']), 0, 'premier coup calme : la suite n’est pas suivie')

  // Mesure de fiabilité : un puzzle de fourchette doit être reconnu.
  const evaluation = await server.ssrLoadModule('/src/analysis/detectorEval.ts')
  check(evaluation.detectedInPuzzle('3r3k/8/8/4N3/8/8/8/4K3 w - - 0 1', ['e5f7', 'h8g8', 'f7d8']).has('fork'), 'la fourchette du puzzle doit être vue')

  // Les motifs incertains ne désignent jamais un point à travailler.
  const { buildTrainingRecommendations } = await server.ssrLoadModule('/src/analysis/trainingRecommendations.ts')
  const pinMisses = Array.from({ length: 8 }, (_, i) => diagnosticGame({ id: 'pin-' + i, fen: absolutePinPosition, bestUci: 'c4b5', bestPv: ['c4b5', 'e8d8', 'b5c6'], playedUci: 'c4d5' }))
  const pinResult = diagnostics.detectSkillDiagnostics(pinMisses)
  equal(pinResult.find((item) => item.themeId === 'pin').evidence, 'isolated', 'un motif incertain n’est jamais une faiblesse récurrente')
  equal(buildTrainingRecommendations(pinResult).some((item) => item.themeId === 'pin'), false, 'ni une recommandation')

  // Promotion après un coup calme du pion.
  equal(evaluation.detectedInPuzzle('7k/8/P7/8/8/8/8/4K3 w - - 0 1', ['a6a7', 'h8g7', 'a7a8q']).has('promotion'), true, 'la promotion au 2e coup doit être vue')
  equal(evaluation.detectedInPuzzle('7k/8/P7/8/8/8/8/4K3 w - - 0 1', ['e1e2', 'h8g7', 'e2e3']).has('promotion'), false, 'sans promotion, rien')

  // Clouage exploité : le cavalier c6 est cloué par le fou b5 sur le roi e8.
  const pinned = '4k3/8/2n5/1B6/3P4/8/8/4K3 w - - 0 1'
  equal(pins.exploitsPin(pinned, 'd4d5'), true, 'attaquer la pièce clouée exploite le clouage')
  equal(pins.exploitsPin(pinned, 'e1e2'), false, 'un coup sans rapport n’exploite rien')
  equal(pins.exploitsPin(pinned, 'b5c6'), false, 'la pièce qui cloue ne compte pas comme exploitation')

  // Prendre la pièce clouée elle-même, pas une prise quelconque à côté du clouage.
  const pinnedAndLoose = '4k3/7p/2n5/1B1Q4/8/8/8/4K2R w K - 0 1'
  equal(pins.capturesPinnedPiece(pinnedAndLoose, 'd5c6'), true, 'prendre la pièce clouée compte')
  equal(pins.capturesPinnedPiece(pinnedAndLoose, 'h1h7'), false, 'une prise sans rapport avec le clouage ne compte pas')

  // Un mat qui ne tient que par le clouage : le pion e2, cloué par la dame e7, ne peut pas
  // prendre le cavalier qui donne mat (position de puzzle validée).
  equal(pins.mateReliesOnPin('r1b1kb1r/pp1pqNpp/5n2/2p5/2Pn4/2NP2P1/PP2PP1P/R1BQKB1R b KQkq - 0 7', 'd4f3'), true,
    'un mat rendu possible par la pièce clouée exploite le clouage')
  equal(pins.mateReliesOnPin('6k1/5ppp/8/8/8/8/8/4R2K w - - 0 1', 'e1e8'), false,
    'un mat sans clouage en place ne repose sur aucun clouage')

  // Un échec livré sur une case que la pièce clouée pourrait prendre exploite le clouage.
  equal(pins.checkUsesPin('3n1rk1/5pp1/4p3/3pP1Q1/3P2N1/4P3/1p5P/2q2RK1 w - - 2 33', 'g4f6'), true,
    'l’échec que la pièce clouée ne peut pas prendre exploite le clouage')
  equal(pins.checkUsesPin('4k3/8/8/8/8/8/8/4K2R w K - 0 1', 'h1h8'), false,
    'un échec sans pièce clouée qui pourrait répondre n’exploite rien')

  console.log(`Tactical regression checks: ${checks} assertions passed`)
} finally {
  await server.close()
}
