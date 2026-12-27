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

export interface GameClusterConfidenceInterval {
  lower: number
  upper: number
  confidenceLevel: 0.95
  method: 'game-cluster-bootstrap'
  resamples: number
  games: number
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
  /** Incertitude estimée en rééchantillonnant des parties entières. */
  meanGameLossWpInterval: GameClusterConfidenceInterval | null
  /** Médiane des moyennes par partie : robuste aux parties atypiques. */
  medianGameLossWp: number | null
  /** Nombre de gaffes / 100 décisions évaluées, agrégé sur les parties. */
  blundersPer100Decisions: number | null
  blundersPer100DecisionsInterval: GameClusterConfidenceInterval | null
  mistakesPer100Decisions: number | null
  mistakesPer100DecisionsInterval: GameClusterConfidenceInterval | null
  inaccuraciesPer100Decisions: number | null
  inaccuraciesPer100DecisionsInterval: GameClusterConfidenceInterval | null
  blunders: number
  mistakes: number
  inaccuracies: number
  byGame: GameDecisionQuality[]
}

const BOOTSTRAP_RESAMPLES = 2000
const MIN_GAMES_FOR_INTERVAL = 20

function median(values: number[]): number | null {
  if (values.length === 0) return null
  const sorted = values.slice().sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[middle]
}

function percentile(sortedValues: number[], probability: number): number {
  const position = (sortedValues.length - 1) * probability
  const lower = Math.floor(position)
  const upper = Math.ceil(position)
  if (lower === upper) return sortedValues[lower]
  const fraction = position - lower
  return sortedValues[lower] * (1 - fraction) + sortedValues[upper] * fraction
}

function stableSeed(gameIds: string[]): number {
  let hash = 2166136261
  for (const character of gameIds.slice().sort().join('|')) {
    hash ^= character.charCodeAt(0)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0 || 1
}

function randomGenerator(initialSeed: number): () => number {
  let state = initialSeed >>> 0 || 1
  return () => {
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    return (state >>> 0) / 0x100000000
  }
}

/**
 * Percentile bootstrap par grappes : chaque unité rééchantillonnée est une partie,
 * jamais un demi-coup. Les intervalles restent absents sous 20 parties exploitables.
 */
function gameClusterInterval<T>(
  games: T[],
  gameIds: string[],
  statistic: (sample: T[]) => number | null,
): GameClusterConfidenceInterval | null {
  if (games.length < MIN_GAMES_FOR_INTERVAL) return null
  const random = randomGenerator(stableSeed(gameIds))
  const estimates: number[] = []
  for (let iteration = 0; iteration < BOOTSTRAP_RESAMPLES; iteration += 1) {
    const sample: T[] = []
    for (let index = 0; index < games.length; index += 1) {
      sample.push(games[Math.floor(random() * games.length)])
    }
    const estimate = statistic(sample)
    if (estimate !== null && Number.isFinite(estimate)) estimates.push(estimate)
  }
  if (estimates.length < BOOTSTRAP_RESAMPLES * 0.95) return null
  estimates.sort((a, b) => a - b)
  return {
    lower: percentile(estimates, 0.025),
    upper: percentile(estimates, 0.975),
    confidenceLevel: 0.95,
    method: 'game-cluster-bootstrap',
    resamples: estimates.length,
    games: games.length,
  }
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

function ratePer100(games: GameDecisionQuality[], key: 'blunders' | 'mistakes' | 'inaccuracies'): number | null {
  const decisions = games.reduce((sum, game) => sum + game.evaluatedDecisions, 0)
  if (decisions === 0) return null
  const count = games.reduce((sum, game) => sum + game[key], 0)
  return count / decisions * 100
}

/**
 * V2 descriptive decision-quality metrics.
 *
 * The independent unit is a game: first summarize each game, then aggregate
 * game-level means so a long game does not automatically outweigh a short one.
 * Confidence intervals use a deterministic cluster bootstrap over whole games.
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
  const gameMeans = byGame.filter((game) => game.meanLossWp !== null)
  const rateGames = byGame.filter((game) => game.evaluatedDecisions > 0)
  const gameMeanValues = gameMeans.map((game) => game.meanLossWp as number)
  const meanGameLossWp = gameMeanValues.length
    ? gameMeanValues.reduce((sum, value) => sum + value, 0) / gameMeanValues.length
    : null
  const intervalSeedIds = rateGames.map((game) => game.gameId)

  const meanGameLossWpInterval = gameClusterInterval(
    gameMeans,
    gameMeans.map((game) => game.gameId),
    (sample) => sample.reduce((sum, game) => sum + (game.meanLossWp ?? 0), 0) / sample.length,
  )
  const intervalForRate = (key: 'blunders' | 'mistakes' | 'inaccuracies') => gameClusterInterval(
    rateGames,
    intervalSeedIds,
    (sample) => ratePer100(sample, key),
  )

  return {
    games: distinctGames.length,
    gamesWithEvaluations: rateGames.length,
    expectedDecisions: expected,
    evaluatedDecisions: evaluated,
    missingEvaluations: byGame.reduce((sum, game) => sum + game.missingEvaluations, 0),
    evaluationCoverage: expected > 0 ? evaluated / expected : null,
    meanGameLossWp,
    meanGameLossWpInterval,
    medianGameLossWp: median(gameMeanValues),
    blundersPer100Decisions: evaluated > 0 ? blunders / evaluated * 100 : null,
    blundersPer100DecisionsInterval: intervalForRate('blunders'),
    mistakesPer100Decisions: evaluated > 0 ? mistakes / evaluated * 100 : null,
    mistakesPer100DecisionsInterval: intervalForRate('mistakes'),
    inaccuraciesPer100Decisions: evaluated > 0 ? inaccuracies / evaluated * 100 : null,
    inaccuraciesPer100DecisionsInterval: intervalForRate('inaccuracies'),
    blunders,
    mistakes,
    inaccuracies,
    byGame,
  }
}
