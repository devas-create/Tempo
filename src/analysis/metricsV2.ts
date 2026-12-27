import type { AnalyzedGame, MoveRecord } from '../data/games'
import { winPercent } from './winPercent'

export interface GameDecisionQuality {
  gameId: string
  expectedDecisions: number
  evaluatedDecisions: number
  missingEvaluations: number
  evaluationCoverage: number | null
  meanLossWp: number | null
  medianLossWp: number | null
  blunders: number
  mistakes: number
  inaccuracies: number
  blundersPer100Decisions: number | null
  mistakesPer100Decisions: number | null
  inaccuraciesPer100Decisions: number | null
}

export interface DecisionQualitySummary {
  games: number
  gamesWithEvaluations: number
  expectedDecisions: number
  evaluatedDecisions: number
  missingEvaluations: number
  evaluationCoverage: number | null
  /** Moyenne des moyennes par partie : chaque partie pèse autant. */
  meanGameLossWp: number | null
  /** Médiane des moyennes par partie : robuste aux parties atypiques. */
  medianGameLossWp: number | null
  /** Nombre de gaffes / 100 décisions évaluées, agrégé sur les parties. */
  blundersPer100Decisions: number | null
  mistakesPer100Decisions: number | null
  inaccuraciesPer100Decisions: number | null
  blunders: number
  mistakes: number
  inaccuracies: number
  byGame: GameDecisionQuality[]
}

function median(values: number[]): number | null {
  if (values.length === 0) return null
  const sorted = values.slice().sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[middle]
}

function lossForPlayer(move: MoveRecord, color: 'white' | 'black'): number | null {
  if (!Number.isFinite(move.beforeCp) || !Number.isFinite(move.afterCp)) return null
  const sign = color === 'white' ? 1 : -1
  return Math.max(0, winPercent(move.beforeCp * sign) - winPercent(move.afterCp * sign))
}

function summarizeGame(game: AnalyzedGame): GameDecisionQuality {
  const movesByPly = new Map<number, MoveRecord>()
  for (const move of game.moves ?? []) {
    if (!movesByPly.has(move.ply)) movesByPly.set(move.ply, move)
  }
  const lossesByPly = new Map<number, number>()
  for (const [ply, move] of movesByPly) {
    const loss = lossForPlayer(move, game.color)
    if (loss !== null) lossesByPly.set(ply, loss)
  }
  const losses = [...lossesByPly.values()]

  // A decision is counted once, at its most severe recorded category.
  const categoryByPly = new Map<number, 'blunder' | 'mistake' | 'inaccuracy'>()
  const severity = { inaccuracy: 1, mistake: 2, blunder: 3 } as const
  for (const error of game.errors) {
    if (!lossesByPly.has(error.ply)) continue
    const previous = categoryByPly.get(error.ply)
    if (!previous || severity[error.category] > severity[previous]) {
      categoryByPly.set(error.ply, error.category)
    }
  }
  const blunders = [...categoryByPly.values()].filter((category) => category === 'blunder').length
  const mistakes = [...categoryByPly.values()].filter((category) => category === 'mistake').length
  const inaccuracies = [...categoryByPly.values()].filter((category) => category === 'inaccuracy').length
  const evaluatedDecisions = lossesByPly.size

  return {
    gameId: game.id,
    expectedDecisions: movesByPly.size,
    evaluatedDecisions,
    missingEvaluations: Math.max(0, movesByPly.size - evaluatedDecisions),
    evaluationCoverage: movesByPly.size > 0 ? evaluatedDecisions / movesByPly.size : null,
    meanLossWp: losses.length > 0 ? losses.reduce((sum, loss) => sum + loss, 0) / losses.length : null,
    medianLossWp: median(losses),
    blunders,
    mistakes,
    inaccuracies,
    blundersPer100Decisions: evaluatedDecisions > 0 ? blunders / evaluatedDecisions * 100 : null,
    mistakesPer100Decisions: evaluatedDecisions > 0 ? mistakes / evaluatedDecisions * 100 : null,
    inaccuraciesPer100Decisions: evaluatedDecisions > 0 ? inaccuracies / evaluatedDecisions * 100 : null,
  }
}

/**
 * V2 descriptive decision-quality metrics.
 *
 * The independent unit is a game: first summarize each game, then aggregate
 * game-level means so a long game does not automatically outweigh a short one.
 * Missing evaluations remain missing; blunders are counted only when their
 * decision has a valid evaluation. This does not claim calibrated skill/Elo.
 */
export function summarizeDecisionQuality(games: AnalyzedGame[]): DecisionQualitySummary {
  // Imports or callers can accidentally provide the same game more than once.
  const distinctGames = [...new Map(games.map((game) => [game.id, game])).values()]
  const byGame = distinctGames.map(summarizeGame)
  const evaluated = byGame.reduce((sum, game) => sum + game.evaluatedDecisions, 0)
  const expected = byGame.reduce((sum, game) => sum + game.expectedDecisions, 0)
  const blunders = byGame.reduce((sum, game) => sum + game.blunders, 0)
  const mistakes = byGame.reduce((sum, game) => sum + game.mistakes, 0)
  const inaccuracies = byGame.reduce((sum, game) => sum + game.inaccuracies, 0)
  const gameMeans = byGame.flatMap((game) => game.meanLossWp === null ? [] : [game.meanLossWp])

  return {
    games: distinctGames.length,
    gamesWithEvaluations: byGame.filter((game) => game.evaluatedDecisions > 0).length,
    expectedDecisions: expected,
    evaluatedDecisions: evaluated,
    missingEvaluations: byGame.reduce((sum, game) => sum + game.missingEvaluations, 0),
    evaluationCoverage: expected > 0 ? evaluated / expected : null,
    meanGameLossWp: gameMeans.length ? gameMeans.reduce((sum, value) => sum + value, 0) / gameMeans.length : null,
    medianGameLossWp: median(gameMeans),
    blundersPer100Decisions: evaluated > 0 ? blunders / evaluated * 100 : null,
    mistakesPer100Decisions: evaluated > 0 ? mistakes / evaluated * 100 : null,
    inaccuraciesPer100Decisions: evaluated > 0 ? inaccuracies / evaluated * 100 : null,
    blunders,
    mistakes,
    inaccuracies,
    byGame,
  }
}
