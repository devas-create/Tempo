import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', optimizeDeps: { noDiscovery: true } })
try {
  const { summarizeAnalysisCoverage } = await server.ssrLoadModule('/src/analysis/analysisCoverage.ts')
  const base = (id, moves, allMoves) => ({ id, opponent: 'Opponent', color: 'white', result: 'win', date: '2026-12-01T00:00:00.000Z', url: id, timeClass: 'rapid', moves, allMoves, errors: [] })
  const full = { ...base('full', [
    { ply: 0, san: 'e4', beforeCp: 10, afterCp: 20, fen: 'fen-a', bestUci: 'e2e4', beforeDepth: 12, afterDepth: 12 },
    { ply: 2, san: 'Nf3', beforeCp: 20, afterCp: 30, fen: 'fen-b', bestUci: 'g1f3', beforeDepth: 18, afterDepth: 18 },
  ]), engineKind: 'wasm', engineName: 'Stockfish 17.1', analysisProfile: { id: 'tempo-v1' } }
  const partial = { ...base('partial', [
    { ply: 0, san: 'd4', beforeCp: 0, afterCp: 5, fen: 'fen-c' },
    { ply: 2, san: 'c4', beforeCp: Number.NaN, afterCp: 5, fen: 'fen-d', bestUci: 'c2c4' },
  ]), engineKind: 'asm', engineName: 'Stockfish 17.1', analysisProfile: { id: 'tempo-v1' } }
  const legacy = base('legacy', undefined, [
    { ply: 0, color: 'white', san: 'e4', beforeCp: 0, afterCp: 10, lossCp: 0, dropWinPct: 0, category: null, fen: 'fen-e', bestUci: 'e2e4', bestMate: null, afterMate: null },
    { ply: 1, color: 'black', san: 'e5', beforeCp: 10, afterCp: 0, lossCp: 0, dropWinPct: 0, category: null, fen: 'fen-f', bestUci: 'e7e5', bestMate: null, afterMate: null },
  ])
  const report = summarizeAnalysisCoverage([full, partial, legacy, base('empty', [])])
  assert.equal(report.games, 4)
  assert.equal(report.gamesWithPlayerMoves, 3)
  assert.equal(report.gamesWithEvaluations, 3)
  assert.equal(report.gamesWithEngineChoices, 2)
  assert.deepEqual(report.engineKinds, { wasm: 1, asm: 1, unknown: 2 })
  assert.deepEqual(report.engineNames, [{ name: 'Stockfish 17.1', games: 2 }])
  assert.deepEqual(report.analysisProfiles, [{ id: 'tempo-v1', games: 2 }])
  assert.equal(report.unknownProfileGames, 2)
  assert.equal(report.expectedDecisions, 5)
  assert.equal(report.evaluatedDecisions, 4)
  assert.equal(report.engineDecisions, 3)
  assert.equal(report.decisionsWithDepth, 2)
  assert.equal(report.averageDepth, 15)
  assert.equal(report.minDepth, 12)
  assert.equal(report.maxDepth, 18)
  assert.equal(report.depthCoverage, 2 / 5)
  assert.equal(report.evaluationCoverage, 4 / 5)
  assert.equal(report.byGame[1].evaluationCoverage, 0.5)
  assert.equal(report.byGame[0].averageDepth, 15)
  assert.equal(report.byGame[2].expectedDecisions, 1, 'fallback allMoves ne compte que les coups du joueur')
  assert.equal(report.byGame[3].evaluationCoverage, null)
  assert.equal(summarizeAnalysisCoverage([]).evaluationCoverage, null)
  console.log('20 assertions passed')
} finally { await server.close() }