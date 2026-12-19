import type { AnalyzedGame } from '../data/games'
import type { TrainingAttempt } from '../data/trainingProgress'
import { computeMetrics, type DomainKey } from './metrics'

export type TransferStatus = 'improving' | 'stable' | 'declining' | 'insufficient'

export interface TrainingTransfer {
  domain: DomainKey
  attempts: number
  beforeGames: number
  afterGames: number
  beforePositions: number
  afterPositions: number
  beforeScore: number | null
  afterScore: number | null
  change: number | null
  status: TransferStatus
}

const WINDOW_SIZE = 10
const MIN_GAMES = 5
const MIN_POSITIONS = 20
const MIN_ATTEMPTS = 3
const MIN_CHANGE = 5

/**
 * Compare les parties avant un bloc d'entraînement et celles qui le suivent.
 * C'est un signal descriptif de transfert, pas une preuve de causalité.
 * Les anciennes tentatives sans domaine sont ignorées plutôt que devinées.
 */
export function summarizeTrainingTransfer(
  games: AnalyzedGame[],
  attempts: TrainingAttempt[],
): TrainingTransfer[] {
  const validGames = games
    .filter((game) => Number.isFinite(Date.parse(game.date)) && (game.moves?.length ?? 0) > 0)
    .slice()
    .sort((a, b) => Date.parse(a.date) - Date.parse(b.date))
  const domains = [...new Set(attempts
    .filter((attempt) => attempt.domain !== undefined && Number.isFinite(attempt.completedAt))
    .map((attempt) => attempt.domain as DomainKey))]

  return domains.map((domain) => {
    const block = attempts
      .filter((attempt) => attempt.domain === domain && Number.isFinite(attempt.completedAt))
      .sort((a, b) => a.completedAt - b.completedAt)
    const firstTraining = block[0]?.completedAt ?? 0
    const lastTraining = block[block.length - 1]?.completedAt ?? 0
    const before = validGames.filter((game) => Date.parse(game.date) < firstTraining).slice(-WINDOW_SIZE)
    const after = validGames.filter((game) => Date.parse(game.date) > lastTraining).slice(0, WINDOW_SIZE)
    const beforeMetric = computeMetrics(before).domains.find((item) => item.key === domain)
    const afterMetric = computeMetrics(after).domains.find((item) => item.key === domain)
    const beforePositions = beforeMetric?.sampleSize ?? 0
    const afterPositions = afterMetric?.sampleSize ?? 0
    const enough = block.length >= MIN_ATTEMPTS
      && before.length >= MIN_GAMES
      && after.length >= MIN_GAMES
      && beforePositions >= MIN_POSITIONS
      && afterPositions >= MIN_POSITIONS
    const beforeScore = enough ? beforeMetric?.score ?? null : null
    const afterScore = enough ? afterMetric?.score ?? null : null
    const change = beforeScore !== null && afterScore !== null ? afterScore - beforeScore : null
    const status: TransferStatus = change === null
      ? 'insufficient'
      : change >= MIN_CHANGE
        ? 'improving'
        : change <= -MIN_CHANGE
          ? 'declining'
          : 'stable'

    return {
      domain,
      attempts: block.length,
      beforeGames: before.length,
      afterGames: after.length,
      beforePositions,
      afterPositions,
      beforeScore,
      afterScore,
      change,
      status,
    }
  }).sort((a, b) => a.domain.localeCompare(b.domain))
}
