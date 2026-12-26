import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', optimizeDeps: { noDiscovery: true } })
try {
  const { isCalmPosition, findCalmMoveSet } = await server.ssrLoadModule('/src/analysis/calmPositions.ts')
  const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
  assert.equal(isCalmPosition(start), true, 'initial position is calm and has enough legal choices')
  assert.equal(findCalmMoveSet(start, [
    { cp: 12, mate: null, best: 'e2e4', pv: ['e2e4'] },
    { cp: -5, mate: null, best: 'd2d4', pv: ['d2d4'] },
    { cp: -11, mate: null, best: 'g1f3', pv: ['g1f3'] },
  ], 18)?.goodMoveUcis.length, 3, 'three quiet moves within the centipawn window are accepted')
  assert.equal(findCalmMoveSet(start, [
    { cp: 0, mate: null, best: 'e2e4', pv: ['e2e4'] },
    { cp: -45, mate: null, best: 'd2d4', pv: ['d2d4'] },
  ], 18), undefined, 'a move outside the score window is not accepted')
  assert.equal(findCalmMoveSet(start, [
    { cp: 0, mate: null, best: 'e2e4', pv: ['e2e4'] },
    { cp: -5, mate: null, best: 'd2d4', pv: ['d2d4'] },
  ], 12), undefined, 'shallow analysis is not enough')
  const checkPosition = '4k3/8/8/8/8/8/4r3/4K3 w - - 0 1'
  assert.equal(isCalmPosition(checkPosition), false, 'positions where the side to move is in check are excluded')
  assert.equal(findCalmMoveSet(checkPosition, [
    { cp: 0, mate: null, best: 'e1d1', pv: ['e1d1'] },
    { cp: -2, mate: null, best: 'e1f1', pv: ['e1f1'] },
  ], 18), undefined, 'checked positions never become calm exercises')
  assert.equal(findCalmMoveSet(start, [
    { cp: 0, mate: null, best: 'e2e4', pv: ['e2e4'] },
    { cp: -2, mate: null, best: 'e2e5', pv: ['e2e5'] },
  ], 18), undefined, 'illegal engine alternatives are discarded')
  assert.equal(findCalmMoveSet(start, [
    { cp: 0, mate: 3, best: 'e2e4', pv: ['e2e4'] },
    { cp: -2, mate: null, best: 'd2d4', pv: ['d2d4'] },
  ], 18), undefined, 'forced-mate scores are excluded')
  console.log('calm positions: all assertions passed')
} finally {
  await server.close()
}
