// Tests de la ré-analyse profonde des moments clés (analyzeGame, moteur simulé).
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

try {
  const analyze = await server.ssrLoadModule('/src/analysis/analyze.ts')
  const parse = await server.ssrLoadModule('/src/chess/parse.ts')

  // 1. Une gaffe profonde est ré-analysée : meilleur coup, évaluations et catégorie recalculés.
  const pgn = [
    '[Event "Test"]',
    '[White "Moi"]',
    '[Black "Adversaire"]',
    '[Result "0-1"]',
    '[WhiteElo "1500"]',
    '[BlackElo "1500"]',
    '',
    '1. e4 e5 2. Qh5 Nc6 3. Qxf7+ Kxf7 0-1',
  ].join('\n')
  const game = {
    url: 'https://www.chess.com/game/test-deep',
    pgn,
    end_time: 1767000000,
    time_class: 'rapid',
    white: { username: 'Moi', result: 'lose' },
    black: { username: 'Adversaire', result: 'win' },
  }

  // An unfinished or missing PGN result must never be silently recorded as a win/loss.
  const unfinishedPgn = [
    '[Event "Unfinished test"]',
    '[White "Moi"]',
    '[Black "Adversaire"]',
    '[Result "*"]',
    '',
    '1. e4 e5 *',
  ].join('\n')
  let unfinishedEngineCalls = 0
  const untouchedEngine = {
    async evalPosition() {
      unfinishedEngineCalls += 1
      return { cp: 0, mate: null }
    },
    terminate() {},
  }
  await assert.rejects(
    () => analyze.analyzeGame(untouchedEngine, { ...game, pgn: unfinishedPgn }, 'white', () => {}),
    /PGN result is missing or unfinished/,
    'an unfinished game must be rejected instead of receiving a fabricated result',
  )
  checks += 1
  equal(unfinishedEngineCalls, 0, 'unfinished games must be rejected before Stockfish analysis')

  const missingResultPgn = '[Event "Missing result"]\n[White "Moi"]\n[Black "Adversaire"]\n\n1. e4 e5 *'
  await assert.rejects(
    () => analyze.analyzeGame(untouchedEngine, { ...game, pgn: missingResultPgn }, 'black', () => {}),
    /PGN result is missing or unfinished/,
    'a PGN without a final result must be rejected',
  )
  checks += 1

  // Chess.com metadata and PGN headers must agree before moves are attributed to a player.
  let identityEngineCalls = 0
  const identityEngine = {
    async evalPosition() {
      identityEngineCalls += 1
      return { cp: 0, mate: null }
    },
    terminate() {},
  }
  await assert.rejects(
    () => analyze.analyzeGame(identityEngine, {
      ...game,
      white: { ...game.white, username: 'DifferentPlayer' },
    }, 'white', () => {}),
    /PGN player headers do not match/,
    'a PGN with player names that disagree with the Chess.com record must be rejected',
  )
  checks += 1
  equal(identityEngineCalls, 0, 'identity mismatch must be rejected before Stockfish analysis')

  const parsed = parse.parsePgn(pgn)
  // Profondeur 12 : tout est égal SAUF la position après Qxf7+ (la dame est perdue).
  // Les scores sont du point de vue du camp au trait, comme Stockfish.
  const shallow = new Map(parsed.fens.map((fen, index) => [fen, { cp: index === 5 ? 900 : 0, mate: null }]))
  // Profondeur 18 : avant le coup, Stockfish voyait un léger avantage et un meilleur coup précis.
  const deep = new Map([
    [parsed.fens[4], { cp: 150, mate: null, best: 'd2d4', pv: ['d2d4', 'd7d5'], lines: [{ cp: 150, mate: null, best: 'd2d4' }, { cp: -150, mate: null, best: 'g1f3' }] }],
    [parsed.fens[5], { cp: 600, mate: null }],
  ])
  const deepCalls = []
  const engine = {
    kind: 'asm',
    engineName: 'Stockfish test build',
    async evalPosition(fen, depth) {
      if (depth >= analyze.DEEP_ANALYSIS_DEPTH) {
        deepCalls.push(fen)
        return deep.get(fen) ?? { cp: 0, mate: null }
      }
      return shallow.get(fen) ?? { cp: 0, mate: null }
    },
    terminate() {},
  }

  const result = await analyze.analyzeGame(engine, game, 'white', () => {})
  equal(result.engineKind, 'asm', 'the game stores the active engine backend')
  equal(result.engineName, 'Stockfish test build', 'the game stores the UCI engine identity')
  equal(result.analysisProfile.id, 'tempo-v3', 'the game stores a versioned analysis profile')
  equal(result.analysisProfile.baseDepth, 12, 'the profile records the base depth')
  equal(result.analysisProfile.deepDepth, 18, 'the profile records the deep-analysis depth')
  equal(result.analysisProfile.skillLevel, 20, 'the profile records the engine skill level')
  equal(result.analysisProfile.multiPv, 1, 'the profile records the MultiPV setting')
  equal(result.analysisProfile.calmDepth, 16, 'the profile records calm-position depth')
  equal(result.analysisProfile.calmMultiPv, 3, 'the profile records calm-position MultiPV')
  equal(result.analysisProfile.calmMaxPositions, 2, 'the profile bounds calm positions per game')

  // Seules les deux positions du moment clé (avant et après Qxf7+) ont été ré-analysées.
  equal(deepCalls.length, 2, 'deux évaluations profondes : avant et après le coup clé')
  check(deepCalls.includes(parsed.fens[4]), 'la position avant la gaffe doit être ré-analysée')
  check(deepCalls.includes(parsed.fens[5]), 'la position après la gaffe doit être ré-analysée')

  const errMove = result.allMoves.find((move) => move.ply === 4)
  equal(errMove.beforeCp, 150, 'l’avant du coup clé vient de l’évaluation profonde')
  equal(errMove.afterCp, -600, 'l’après du coup clé vient de l’évaluation profonde')
  equal(errMove.bestUci, 'd2d4', 'le meilleur coup vient de l’évaluation profonde')
  equal(errMove.bestPv.join(' '), 'd2d4 d7d5', 'la variante vient de l’évaluation profonde')
  equal(errMove.category, 'blunder', 'la gaffe reste classée avec les données profondes')

  const stored = result.moves.find((move) => move.ply === 4)
  equal(stored.secondUci, 'g1f3', 'le 2e meilleur coup du moment clé est enregistré')
  check(stored.secondGapWp > 20, 'l’écart avec le 2e coup est mesuré en chances de gain')

  // La courbe reprend aussi les évaluations profondes des positions ré-analysées.
  equal(result.allCp[4], 150, 'la courbe reprend l’évaluation profonde avant la gaffe')
  equal(result.allCp[5], -600, 'la courbe reprend l’évaluation profonde après la gaffe')
  const quietMove = result.moves.find((move) => move.ply === 2)
  equal(quietMove.beforeCp, 0, 'un coup sans erreur n’est pas ré-analysé')

  // L’erreur est bien enregistrée avec les données profondes.
  equal(result.errors.filter((error) => error.ply === 4).length, 1, 'la gaffe figure dans les erreurs')

  // 1b. Les erreurs enregistrées doivent être strictement celles du joueur analysé.
  // La même partie est ensuite analysée côté Noir : la gaffe blanche reste visible
  // dans allMoves, mais ne doit jamais entrer dans black.errors ni ses statistiques.
  const blackResult = await analyze.analyzeGame(engine, game, 'black', () => {})
  check(blackResult.allMoves.some((move) => move.ply === 4 && move.color === 'white' && move.category === 'blunder'),
    'la vue complète conserve la gaffe de l’adversaire')
  check(!blackResult.moves.some((move) => move.ply === 4),
    'les coups du joueur Noir ne doivent pas contenir le coup blanc')
  check(!blackResult.errors.some((error) => error.ply === 4),
    'la gaffe blanche ne doit pas être enregistrée comme une erreur du joueur Noir')
  check(result.errors.some((error) => error.ply === 4 && result.moves.some((move) => move.ply === error.ply)),
    'une erreur du joueur doit correspondre à un de ses coups enregistrés')
  check(blackResult.errors.every((error) => blackResult.moves.some((move) => move.ply === error.ply)),
    'chaque erreur noire doit correspondre à un coup noir observé')

  // 2. Une ré-analyse qui échoue retombe sur la profondeur 12 sans faire échouer la partie.
  const failingEngine = {
    async evalPosition(fen, depth) {
      if (depth >= analyze.DEEP_ANALYSIS_DEPTH) throw new Error('engine timeout')
      return shallow.get(fen) ?? { cp: 0, mate: null }
    },
    terminate() {},
  }
  const fallback = await analyze.analyzeGame(failingEngine, game, 'white', () => {})
  const fallbackMove = fallback.allMoves.find((move) => move.ply === 4)
  equal(fallbackMove.beforeCp, 0, 'en cas d’échec du moteur, l’avant du coup reste en profondeur 12')
  equal(fallbackMove.afterCp, -900, 'en cas d’échec du moteur, l’après du coup reste en profondeur 12')
  equal(fallbackMove.category, 'blunder', 'la gaffe reste détectée en profondeur 12')

  // 3. Une partie sans moment clé ne déclenche aucune ré-analyse profonde.
  deepCalls.length = 0
  const calmPgn = [
    '[Event "Test"]',
    '[White "Moi"]',
    '[Black "Adversaire"]',
    '[Result "1-0"]',
    '[WhiteElo "1500"]',
    '[BlackElo "1500"]',
    '',
    '1. e4 e5 2. Nf3 Nc6 1-0',
  ].join('\n')
  const calmParsed = parse.parsePgn(calmPgn)
  const calmShallow = new Map(calmParsed.fens.map((fen, index) => [fen, { cp: index % 2 === 0 ? 30 : -30, mate: null }]))
  const calmEngine = {
    async evalPosition(fen, depth) {
      if (depth >= analyze.DEEP_ANALYSIS_DEPTH) {
        deepCalls.push(fen)
        return { cp: 30, mate: null }
      }
      return calmShallow.get(fen) ?? { cp: 30, mate: null }
    },
    terminate() {},
  }
  await analyze.analyzeGame(calmEngine, { ...game, pgn: calmPgn }, 'white', () => {})
  equal(deepCalls.length, 0, 'aucune ré-analyse profonde sans gaffe ni erreur')

  // 4. Pendule : temps restant et temps passé lus dans le PGN.
  const clockPgn = calmPgn
    .replace('[Result "1-0"]', '[Result "1-0"]\n[TimeControl "600+5"]')
    .replace('1. e4 e5 2. Nf3 Nc6', '1. e4 {[%clk 0:09:58]} e5 {[%clk 0:09:59]} 2. Nf3 {[%clk 0:09:33.5]} Nc6 {[%clk 0:09:50]}')
  const timed = await analyze.analyzeGame(calmEngine, { ...game, pgn: clockPgn }, 'white', () => {})
  equal(timed.moves[0].spentSeconds, 7, 'premier coup : départ moins pendule plus incrément')
  equal(timed.moves[1].clockBefore, 598, 'pendule avant mon 2e coup')
  equal(timed.moves[1].spentSeconds, 29.5, 'temps passé sur le 2e coup')

  const timeStats = await server.ssrLoadModule('/src/analysis/timeStats.ts')
  const sample = (ply, clockBefore, spentSeconds, afterCp) => ({ ply, san: 'x', beforeCp: 0, afterCp, baseSeconds: 600, clockBefore, spentSeconds })
  const stats = timeStats.computeTimeStats([{ color: 'white', moves: [
    sample(2, 600, 1, -900), sample(20, 40, 2, -900), sample(22, 300, 3, -900), sample(24, 300, 30, 0),
  ] }])
  equal(stats.pressed.errors, 1, 'erreur en manque de temps')
  equal(stats.fast.moves, 1, 'les coups d’ouverture ne comptent pas comme joués trop vite')
  equal(stats.thought.errors, 0, 'coup réfléchi sans erreur')

  // Une partie déjà analysée avec les réglages actuels est réutilisée.
  equal(analyze.reusableAnalysis([result], game.url)?.id, game.url, 'analyse actuelle réutilisée')
  equal(analyze.reusableAnalysis([{ ...result, analysisProfile: { ...result.analysisProfile, id: 'tempo-v2' } }], game.url), undefined, 'ancienne version réanalysée')
  equal(analyze.reusableAnalysis([result], 'https://www.chess.com/game/autre'), undefined, 'nouvelle partie analysée')

  console.log(`${checks} assertions passed`)
} finally {
  await server.close()
}

function check(condition, message) {
  checks += 1
  assert.ok(condition, message)
}
