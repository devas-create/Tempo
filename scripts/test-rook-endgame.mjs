import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})

try {
  const { analyzeRookEndgame } = await server.ssrLoadModule('/src/analysis/rookEndgame.ts')

  const behind = analyzeRookEndgame('7k/8/8/P7/8/8/8/R3K3 w - - 0 1')
  assert.ok(behind)
  assert.deepEqual(behind.white.passedPawns, ['a5'])
  assert.equal(behind.white.rooks[0].fileStatus, 'semi-open')
  assert.equal(behind.white.rooks[0].behindPassedPawn, true)
  assert.equal(behind.white.rooks[0].onSeventhRank, false)

  const seventh = analyzeRookEndgame('7k/8/8/8/8/8/8/R3K2R w - - 0 1')
  assert.ok(seventh)
  assert.equal(seventh.white.rookCount, 2)
  assert.equal(seventh.white.rooks[1].onSeventhRank, false)
  assert.equal(seventh.white.rooks[0].fileStatus, 'open')

  const seventhRank = analyzeRookEndgame('7k/8/8/8/8/8/8/4K1R1 w - - 0 1')
  assert.ok(seventhRank)
  assert.equal(seventhRank.white.rooks[0].onSeventhRank, false)

  const blocked = analyzeRookEndgame('7k/8/8/P7/8/p7/8/R3K3 w - - 0 1')
  assert.ok(blocked)
  assert.deepEqual(blocked.white.passedPawns, [])
  assert.equal(blocked.white.rooks[0].fileStatus, 'closed')
  assert.equal(blocked.white.rooks[0].behindPassedPawn, false)

  assert.equal(analyzeRookEndgame('4k3/8/8/8/4K3/8/4B3/8 w - - 0 1'), null)
  assert.equal(analyzeRookEndgame('invalid fen'), null)
  console.log(JSON.stringify({ label: 'rook endgame geometry; synthetic regression fixtures only', scenarios: 6, validation: 'passed' }, null, 2))
} finally {
  await server.close()
}
