import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', optimizeDeps: { noDiscovery: true } })

try {
  const a = await server.ssrLoadModule('/src/analysis/analyze.ts')
  const game = {
    url: 'https://www.chess.com/game/live/1', end_time: 1, time_class: 'blitz', white: { username: 'me' }, black: { username: 'you' },
    pgn: '[White "me"]\n[Black "you"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 1-0',
  }
  // À faible profondeur, 2. Nf3 paraît être une petite imprécision ; à 18, une vraie gaffe.
  const calls = []
  const engine = {
    kind: 'wasm', engineName: 'fake',
    async evalPosition(fen, depth) {
      calls.push(depth)
      const afterNf3 = fen.startsWith('rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2')
      const blackToMove = fen.split(' ')[1] === 'b'
      const white = afterNf3 ? (depth >= 18 ? -400 : -130) : 0
      return { cp: blackToMove ? -white : white, mate: null, depth, best: fen.split(' ')[1] === 'w' ? 'd2d4' : 'd7d5', lines: [] }
    },
  }
  const quick = await a.analyzeGame(engine, game, 'white', () => {})
  assert.equal(quick.errors.find((e) => e.ply === 2)?.category, 'inaccuracy')
  assert.equal(a.needsRefine(quick), true)

  calls.length = 0
  const refined = await a.refineGame(engine, quick)
  assert.equal(refined.errors.find((e) => e.ply === 2)?.category, 'blunder')
  assert.equal(refined.analysisProfile.id, 'tempo-v5')
  assert.equal(a.isRefinedBothSides(refined), true)
  assert.equal(a.needsRefine(refined), false)
  assert.equal(a.reusableAnalysis([refined], game.url)?.id, game.url, 'une partie affinée n’est pas réanalysée')
  assert.deepEqual(calls, [18, 18, 18], 'les coups suspects des deux camps (2. Nf3 et 2... Nc6) sont recalculés, pas les autres ; la position partagée une seule fois')
  assert.equal(refined.moves.length, 3)
  assert.equal(refined.allCp[3], -400)
  assert.equal(refined.allMoves.length, 6)

  // Un ancien affinage (tes coups seulement) est à compléter, sans réanalyse complète.
  const old = { ...refined, analysisProfile: { ...refined.analysisProfile, id: 'tempo-v4' } }
  assert.equal(a.needsRefine(old), true)
  assert.equal(a.isRefinedBothSides(old), false)
  assert.equal(a.reusableAnalysis([old], game.url)?.id, game.url)

  // Les coups adverses douteux sont vérifiés comme les tiens : ici on joue les Noirs, 2. Nf3 est à l'adversaire.
  const asBlack = await a.analyzeGame(engine, game, 'black', () => {})
  calls.length = 0
  const both = await a.refineGame(engine, asBlack)
  assert.deepEqual(calls, [18, 18, 18])
  assert.equal(Math.round(both.allMoves[2].dropWinPct) >= 30, true, 'la gaffe adverse est confirmée en profondeur')

  // Le coup joué est celui que recommande l'analyse profonde : ce n'est pas une erreur.
  const agrees = { ...engine, async evalPosition(fen, depth) { return { ...(await engine.evalPosition(fen, depth)), best: depth >= 18 ? 'g1f3' : 'd2d4' } } }
  assert.equal((await a.refineGame(agrees, quick)).errors.find((e) => e.ply === 2), undefined)

  // Moteur en échec : la partie reste à affiner.
  await assert.rejects(() => a.refineGame({ ...engine, async evalPosition() { throw new Error('timeout') } }, quick))

  console.log('Refine: all assertions passed')
} finally {
  await server.close()
}
