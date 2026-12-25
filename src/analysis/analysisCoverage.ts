import type { AnalyzedGame, MoveRecord, AnalyzedPly } from '../data/games'

export interface GameAnalysisCoverage {
  gameId: string
  expectedDecisions: number
  evaluatedDecisions: number
  engineDecisions: number
  evaluationCoverage: number | null
  hasPlayerMoves: boolean
}

export interface AnalysisCoverage {
  games: number
  gamesWithPlayerMoves: number
  gamesWithEvaluations: number
  gamesWithEngineChoices: number
  expectedDecisions: number
  evaluatedDecisions: number
  engineDecisions: number
  evaluationCoverage: number | null
  byGame: GameAnalysisCoverage[]
}

type Decision = Pick<MoveRecord, 'beforeCp' | 'afterCp' | 'bestUci' | 'fen'> |
  Pick<AnalyzedPly, 'beforeCp' | 'afterCp' | 'bestUci' | 'fen'>

function isFiniteEvaluation(move: Decision): boolean {
  return Number.isFinite(move.beforeCp) && Number.isFinite(move.afterCp)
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
      hasPlayerMoves: decisions.length > 0,
    }
  })
  const expectedDecisions = byGame.reduce((sum, item) => sum + item.expectedDecisions, 0)
  const evaluatedDecisions = byGame.reduce((sum, item) => sum + item.evaluatedDecisions, 0)
  return {
    games: games.length,
    gamesWithPlayerMoves: byGame.filter((item) => item.hasPlayerMoves).length,
    gamesWithEvaluations: byGame.filter((item) => item.evaluatedDecisions > 0).length,
    gamesWithEngineChoices: byGame.filter((item) => item.engineDecisions > 0).length,
    expectedDecisions,
    evaluatedDecisions,
    engineDecisions: byGame.reduce((sum, item) => sum + item.engineDecisions, 0),
    evaluationCoverage: expectedDecisions ? evaluatedDecisions / expectedDecisions : null,
    byGame,
  }
}