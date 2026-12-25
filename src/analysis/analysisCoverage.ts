import type { AnalyzedGame, MoveRecord, AnalyzedPly } from '../data/games'

export interface GameAnalysisCoverage {
  gameId: string
  expectedDecisions: number
  evaluatedDecisions: number
  engineDecisions: number
  decisionsWithDepth: number
  averageDepth: number | null
  minDepth: number | null
  maxDepth: number | null
  depthCoverage: number | null
  evaluationCoverage: number | null
  hasPlayerMoves: boolean
}

export interface AnalysisCoverage {
  games: number
  gamesWithPlayerMoves: number
  gamesWithEvaluations: number
  gamesWithEngineChoices: number
  engineKinds: { wasm: number; asm: number; unknown: number }
  engineNames: Array<{ name: string; games: number }>
  analysisProfiles: Array<{ id: string; games: number }>
  unknownProfileGames: number
  expectedDecisions: number
  evaluatedDecisions: number
  engineDecisions: number
  decisionsWithDepth: number
  averageDepth: number | null
  minDepth: number | null
  maxDepth: number | null
  depthCoverage: number | null
  evaluationCoverage: number | null
  byGame: GameAnalysisCoverage[]
}

type Decision =
  | Pick<MoveRecord, 'beforeCp' | 'afterCp' | 'bestUci' | 'fen' | 'beforeDepth' | 'afterDepth'>
  | Pick<AnalyzedPly, 'beforeCp' | 'afterCp' | 'bestUci' | 'fen' | 'depth'>

function isFiniteEvaluation(move: Decision): boolean {
  return Number.isFinite(move.beforeCp) && Number.isFinite(move.afterCp)
}

function depthFor(move: Decision): number | undefined {
  // Current player-only records store the depth before the played move.
  // Legacy allMoves entries store one depth for the analyzed position.
  const depth = (move as Pick<MoveRecord, 'beforeDepth'>).beforeDepth ??
    (move as Pick<AnalyzedPly, 'depth'>).depth
  return typeof depth === 'number' && Number.isFinite(depth) && depth > 0 ? depth : undefined
}

function decisionsFor(game: AnalyzedGame): Decision[] {
  // moves is the canonical player-only collection. Older variants may only
  // have allMoves, in which case explicitly select the player's color.
  if (Array.isArray(game.moves)) return game.moves
  return (game.allMoves ?? []).filter((move) => move.color === game.color)
}

/**
 * Reports what the stored analysis can actually support. This deliberately
 * does not turn a coverage percentage into a confidence verdict: confidence
 * thresholds belong to each future diagnostic and must be calibrated there.
 */
export function summarizeAnalysisCoverage(games: AnalyzedGame[]): AnalysisCoverage {
  const byGame = games.map((game): GameAnalysisCoverage => {
    const decisions = decisionsFor(game)
    const evaluatedDecisions = decisions.filter(isFiniteEvaluation).length
    const depths = decisions.flatMap((move) => {
      const depth = depthFor(move)
      return depth === undefined ? [] : [depth]
    })
    const engineDecisions = decisions.filter((move) =>
      isFiniteEvaluation(move) && typeof move.bestUci === 'string' &&
      move.bestUci.length >= 4 && typeof move.fen === 'string' && move.fen.length > 0,
    ).length
    return {
      gameId: game.id,
      expectedDecisions: decisions.length,
      evaluatedDecisions,
      engineDecisions,
      evaluationCoverage: decisions.length ? evaluatedDecisions / decisions.length : null,
      decisionsWithDepth: depths.length,
      averageDepth: depths.length ? depths.reduce((sum, depth) => sum + depth, 0) / depths.length : null,
      minDepth: depths.length ? Math.min(...depths) : null,
      maxDepth: depths.length ? Math.max(...depths) : null,
      depthCoverage: decisions.length ? depths.length / decisions.length : null,
      hasPlayerMoves: decisions.length > 0,
    }
  })
  const expectedDecisions = byGame.reduce((sum, item) => sum + item.expectedDecisions, 0)
  const evaluatedDecisions = byGame.reduce((sum, item) => sum + item.evaluatedDecisions, 0)
  const decisionsWithDepth = byGame.reduce((sum, item) => sum + item.decisionsWithDepth, 0)
  const depths = byGame.flatMap((item) => [
    ...(item.minDepth === null ? [] : [item.minDepth]),
    ...(item.maxDepth === null ? [] : [item.maxDepth]),
  ])
  const depthSamples = byGame.reduce((sum, item) => sum + item.decisionsWithDepth, 0)
  const weightedDepthTotal = byGame.reduce(
    (sum, item) => sum + (item.averageDepth === null ? 0 : item.averageDepth * item.decisionsWithDepth),
    0,
  )
  return {
    games: games.length,
    gamesWithPlayerMoves: byGame.filter((item) => item.hasPlayerMoves).length,
    gamesWithEvaluations: byGame.filter((item) => item.evaluatedDecisions > 0).length,
    gamesWithEngineChoices: byGame.filter((item) => item.engineDecisions > 0).length,
    engineKinds: {
      wasm: games.filter((game) => game.engineKind === 'wasm').length,
      asm: games.filter((game) => game.engineKind === 'asm').length,
      unknown: games.filter((game) => game.engineKind !== 'wasm' && game.engineKind !== 'asm').length,
    },
    engineNames: [...games.reduce((counts, game) => {
      if (game.engineName) counts.set(game.engineName, (counts.get(game.engineName) ?? 0) + 1)
      return counts
    }, new Map<string, number>())].map(([name, count]) => ({ name, games: count })).sort((a, b) => b.games - a.games || a.name.localeCompare(b.name)),
    analysisProfiles: [...games.reduce((counts, game) => {
      const id = game.analysisProfile?.id
      if (typeof id === 'string' && id.length > 0) counts.set(id, (counts.get(id) ?? 0) + 1)
      return counts
    }, new Map<string, number>())].map(([id, count]) => ({ id, games: count })).sort((a, b) => b.games - a.games || a.id.localeCompare(b.id)),
    unknownProfileGames: games.filter((game) => !game.analysisProfile?.id).length,
    expectedDecisions,
    evaluatedDecisions,
    engineDecisions: byGame.reduce((sum, item) => sum + item.engineDecisions, 0),
    decisionsWithDepth,
    averageDepth: depthSamples ? weightedDepthTotal / depthSamples : null,
    minDepth: depths.length ? Math.min(...byGame.flatMap((item) => item.minDepth === null ? [] : [item.minDepth])) : null,
    maxDepth: depths.length ? Math.max(...byGame.flatMap((item) => item.maxDepth === null ? [] : [item.maxDepth])) : null,
    depthCoverage: expectedDecisions ? decisionsWithDepth / expectedDecisions : null,
    evaluationCoverage: expectedDecisions ? evaluatedDecisions / expectedDecisions : null,
    byGame,
  }
}
