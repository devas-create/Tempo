import type { AnalyzedGame } from '../data/games'

/**
 * Mesures descriptives, pas une classification psychologique ou stratégique.
 * Les taux sont calculés par partie puis moyennés : une partie longue ne domine
 * pas artificiellement l'échantillon. La perte de chances vient uniquement de
 * allMoves.dropWinPct, calculé par l'analyse de coups de Tempo.
 */
export interface StyleFeaturesSummary {
  checkRate: number | null
  captureRate: number | null
  averageWinChanceLoss: number | null
}

export interface PlayerStyleProfile {
  games: number
  sufficient: boolean
  decisions: number
  engineDecisions: number
  features: StyleFeaturesSummary
}

interface GameEvidence {
  checkRate: number
  captureRate: number
  averageWinChanceLoss: number | null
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

  return {
    checkRate: ownMoves.filter((move) => move.san.includes('+') || move.san.includes('#')).length / ownMoves.length,
    captureRate: ownMoves.filter((move) => move.san.includes('x')).length / ownMoves.length,
    averageWinChanceLoss: engineLosses.length > 0
      ? engineLosses.reduce((sum, value) => sum + value, 0) / engineLosses.length
      : null,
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
  }
}

/** Profil descriptif. Cinq parties constituent un seuil d'affichage, pas une validation statistique. */
export function detectPlayerStyle(games: AnalyzedGame[]): PlayerStyleProfile {
  const evidence = games.map(gameEvidence).filter((item): item is GameEvidence => item !== null)
  return {
    games: evidence.length,
    sufficient: evidence.length >= 5,
    decisions: evidence.reduce((sum, item) => sum + item.decisions, 0),
    engineDecisions: evidence.reduce((sum, item) => sum + item.engineDecisions, 0),
    features: {
      checkRate: mean(evidence.map((item) => item.checkRate)),
      captureRate: mean(evidence.map((item) => item.captureRate)),
      averageWinChanceLoss: mean(evidence.map((item) => item.averageWinChanceLoss)),
    },
  }
}
