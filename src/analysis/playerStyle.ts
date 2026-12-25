import type { AnalyzedGame } from '../data/games'
import { winPercent } from './metrics'

/**
 * Mesures descriptives, pas une classification psychologique ou stratégique.
 * Les taux d'actions sont calculés par partie puis moyennés. La perte de chances
 * vient des analyses Stockfish de chaque demi-coup.
 */
export const ADVANTAGE_WIN_CHANCE_THRESHOLD = 70
export const SIGNIFICANT_ADVANTAGE_DROP = 10

export interface StyleFeaturesSummary {
  checkRate: number | null
  captureRate: number | null
  averageWinChanceLoss: number | null
  advantageDropRate: number | null
}

export interface PlayerStyleProfile {
  games: number
  sufficient: boolean
  decisions: number
  engineDecisions: number
  advantageDecisions: number
  advantageDrops: number
  advantageGames: number
  features: StyleFeaturesSummary
}

interface GameEvidence {
  checkRate: number
  captureRate: number
  averageWinChanceLoss: number | null
  advantageDropRate: number | null
  advantageDecisions: number
  advantageDrops: number
  decisions: number
  engineDecisions: number
}

function gameEvidence(game: AnalyzedGame): GameEvidence | null {
  const ownMoves = (game.allMoves ?? []).length > 0
    ? (game.allMoves ?? []).filter((move) => move.color === game.color)
    : (game.moves ?? [])
  if (ownMoves.length === 0) return null

  const engineLosses = (game.allMoves ?? [])
    .filter((move) => move.color === game.color)
    .map((move) => move.dropWinPct)
    .filter((value): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100)

  // On ne mesure la préservation que lorsque la position était déjà favorable
  // avant le coup du joueur. Chaque paire avant/après est évaluée dans la même
  // analyse de position ; aucune comparaison entre profondeurs différentes.
  const advantageMoves = ownMoves.filter((move) => {
    if (!Number.isFinite(move.beforeCp) || !Number.isFinite(move.afterCp)) return false
    const beforeForPlayer = move.beforeCp * (game.color === 'white' ? 1 : -1)
    return winPercent(beforeForPlayer) >= ADVANTAGE_WIN_CHANCE_THRESHOLD
  })
  const advantageDrops = advantageMoves.filter((move) => {
    const sign = game.color === 'white' ? 1 : -1
    const before = winPercent(move.beforeCp * sign)
    const after = winPercent(move.afterCp * sign)
    return Math.max(0, before - after) >= SIGNIFICANT_ADVANTAGE_DROP
  }).length

  return {
    checkRate: ownMoves.filter((move) => move.san.includes('+') || move.san.includes('#')).length / ownMoves.length,
    captureRate: ownMoves.filter((move) => move.san.includes('x')).length / ownMoves.length,
    averageWinChanceLoss: engineLosses.length > 0
      ? engineLosses.reduce((sum, value) => sum + value, 0) / engineLosses.length
      : null,
    advantageDropRate: advantageMoves.length > 0 ? advantageDrops / advantageMoves.length : null,
    advantageDecisions: advantageMoves.length,
    advantageDrops,
    decisions: ownMoves.length,
    engineDecisions: engineLosses.length,
  }
}

function mean(values: Array<number | null>): number | null {
  const known = values.filter((value): value is number => value !== null && Number.isFinite(value))
  return known.length > 0 ? known.reduce((sum, value) => sum + value, 0) / known.length : null
}

/** Mesures brutes agrégées par partie ; aucune note de style n'est fabriquée. */
export function styleFeatures(games: AnalyzedGame[]): StyleFeaturesSummary {
  const evidence = games.map(gameEvidence).filter((item): item is GameEvidence => item !== null)
  return {
    checkRate: mean(evidence.map((item) => item.checkRate)),
    captureRate: mean(evidence.map((item) => item.captureRate)),
    averageWinChanceLoss: mean(evidence.map((item) => item.averageWinChanceLoss)),
    advantageDropRate: mean(evidence.map((item) => item.advantageDropRate)),
  }
}

/**
 * Profil descriptif. Le taux de baisse d'avantage est une moyenne par partie
 * parmi les parties ayant au moins une décision prise avec >=70 % de chances
 * de gain estimées avant le coup. Ce n'est pas une mesure de résultat final.
 */
export function detectPlayerStyle(games: AnalyzedGame[]): PlayerStyleProfile {
  const evidence = games.map(gameEvidence).filter((item): item is GameEvidence => item !== null)
  const advantageEvidence = evidence.filter((item) => item.advantageDecisions > 0)
  return {
    games: evidence.length,
    sufficient: evidence.length >= 5,
    decisions: evidence.reduce((sum, item) => sum + item.decisions, 0),
    engineDecisions: evidence.reduce((sum, item) => sum + item.engineDecisions, 0),
    advantageDecisions: evidence.reduce((sum, item) => sum + item.advantageDecisions, 0),
    advantageDrops: evidence.reduce((sum, item) => sum + item.advantageDrops, 0),
    advantageGames: advantageEvidence.length,
    features: {
      checkRate: mean(evidence.map((item) => item.checkRate)),
      captureRate: mean(evidence.map((item) => item.captureRate)),
      averageWinChanceLoss: mean(evidence.map((item) => item.averageWinChanceLoss)),
      advantageDropRate: mean(advantageEvidence.map((item) => item.advantageDropRate)),
    },
  }
}
