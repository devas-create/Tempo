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
  assert.equal(refined.analysisProfile.id, 'tempo-v4')
  assert.equal(a.needsRefine(refined), false)
  assert.equal(a.reusableAnalysis([refined], game.url)?.id, game.url, 'une partie affinée n’est pas réanalysée')
  assert.deepEqual(calls, [18, 18], 'seul le coup suspect est recalculé')
  assert.equal(refined.moves.length, 3)
  assert.equal(refined.allCp[3], -400)
  assert.equal(refined.allMoves.length, 6)

  // Le coup joué est celui que recommande l'analyse profonde : ce n'est pas une erreur.
  const agrees = { ...engine, async evalPosition(fen, depth) { return { ...(await engine.evalPosition(fen, depth)), best: depth >= 18 ? 'g1f3' : 'd2d4' } } }
  assert.equal((await a.refineGame(agrees, quick)).errors.find((e) => e.ply === 2), undefined)

  // Moteur en échec : la partie reste à affiner.
  await assert.rejects(() => a.refineGame({ ...engine, async evalPosition() { throw new Error('timeout') } }, quick))

  console.log('Refine: all assertions passed')
} finally {
  await server.close()
}
