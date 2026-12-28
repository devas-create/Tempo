import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { Chess } from 'chess.js'

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})

try {
  const { buildRepertoire, REPERTOIRE_LINE_PLIES } = await server.ssrLoadModule('/src/analysis/repertoire.ts')

  let counter = 0
  function makeGame(color, sans, result = 'win', withEngine = true) {
    const chess = new Chess()
    const moves = []
    const allSans = []
    sans.forEach((san, ply) => {
      const legalBefore = chess.moves({ verbose: true })
      const fen = chess.fen()
      const move = chess.move(san)
      allSans.push(move.san)
      const isPlayer = (ply % 2 === 0) === (color === 'white')
      if (isPlayer) {
        const best = legalBefore.find((item) => item.from + item.to !== move.from + move.to) ?? legalBefore[0]
        moves.push({
          ply,
          san: move.san,
          beforeCp: 0,
          afterCp: 0,
          fen: withEngine ? fen : undefined,
          bestUci: withEngine && best ? best.from + best.to + (best.promotion ?? '') : undefined,
          playedUci: move.from + move.to + (move.promotion ?? ''),
        })
      }
    })
    counter += 1
    return {
      id: `game-${counter}`,
      opponent: 'Test',
      color,
      result,
      date: '2026-01-01',
      url: '',
      timeClass: 'blitz',
      moves,
      errors: [],
      allSans,
    }
  }

  const spanish = ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6', 'O-O']
  const lines = buildRepertoire([
    makeGame('white', spanish, 'win'),
    makeGame('white', spanish, 'draw'),
    makeGame('white', spanish, 'loss'),
  ])
  assert.equal(lines.length, 1, 'three games with the same line produce one repertoire line')
  const line = lines[0]
  assert.equal(line.games, 3)
  assert.equal(line.wins, 1)
  assert.equal(line.draws, 1)
  assert.equal(line.losses, 1)
  assert.equal(line.color, 'white')
  assert.equal(line.sans.length, REPERTOIRE_LINE_PLIES, 'line key is the shared prefix')
  assert.deepEqual(line.sans, ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6'])
  assert.equal(line.sourcePly, REPERTOIRE_LINE_PLIES, 'review card is the first player move after the prefix')
  assert.equal(line.playedSan, 'Ba4')
  assert.ok(line.fen && line.bestUci && line.bestSan && line.playedUci, 'review card carries a playable position and solution')

  const alternateBranches = buildRepertoire([
    makeGame('white', ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6']),
    makeGame('white', ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Bc5']),
    makeGame('white', ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Bxc6', 'dxc6']),
    makeGame('white', ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Bxc6', 'dxc6']),
  ])
  assert.equal(alternateBranches.length, 2, 'different moves after the shared prefix form distinct branches')
  assert.deepEqual(alternateBranches.map((item) => item.playedSan).sort(), ['Ba4', 'Bxc6'])
  assert.ok(alternateBranches.every((item) => item.games === 2), 'branch statistics count only games that played that move')

  const solo = buildRepertoire([makeGame('white', ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'Bf4', 'Bb4'])])
  assert.equal(solo.length, 0, 'a line played once is not a repertoire line')

  const sicilian = ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6']
  const blackLines = buildRepertoire([
    makeGame('black', sicilian),
    makeGame('black', sicilian),
  ])
  assert.equal(blackLines.length, 1, 'black repertoire lines are detected')
  assert.equal(blackLines[0].color, 'black')
  assert.equal(blackLines[0].sourcePly, REPERTOIRE_LINE_PLIES + 1, 'black divergence is one ply after the prefix')

  const mixed = buildRepertoire([
    makeGame('white', spanish),
    makeGame('white', spanish),
    makeGame('black', sicilian),
    makeGame('black', sicilian),
  ])
  assert.equal(mixed.length, 2, 'white and black lines are kept separate')

  const noEngine = buildRepertoire([
    makeGame('white', spanish, 'win', false),
    makeGame('white', spanish, 'win', false),
  ])
  assert.equal(noEngine.length, 0, 'lines without engine data on the divergence move are skipped')

  assert.equal(buildRepertoire([]).length, 0, 'no games means no repertoire')

  console.log('repertoire: all assertions passed')
} finally {
  await server.close()
}
