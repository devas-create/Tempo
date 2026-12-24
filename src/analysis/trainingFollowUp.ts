// Suit la question « tu as travaillé ce motif, en rates-tu moins depuis ? ».
// On compare les occasions manquées dans les parties jouées AVANT le premier
// entraînement du motif à celles des parties d'APRÈS. Rien n'est causel :
// c'est une observation, présentée comme telle, avec des seuils de volume.
import { DIAGNOSTIC_THEME_IDS, skillDiagnosticsPerGame, type DiagnosticThemeId } from './skillDiagnostics'
import type { AnalyzedGame } from '../data/games'
import type { TrainingAttempt } from '../data/trainingProgress'

export type FollowUpVerdict = 'improving' | 'stable' | 'declining' | 'insufficient'

export interface ThemeFollowUp {
  theme: DiagnosticThemeId
  attempts: number
  /** Date (timestamp) du premier entraînement sur ce motif. */
  trainedSince: number
  missedBefore: number
  opportunitiesBefore: number
  missedAfter: number
  opportunitiesAfter: number
  verdict: FollowUpVerdict
}

/** Il faut assez d'occasions observées de chaque côté pour comparer des taux. */
const MIN_OPPORTUNITIES = 5
/** Assez de tentatives d'entraînement pour parler d'un « travail » du motif. */
const MIN_ATTEMPTS = 5
/** Écart de taux au-delà duquel on parle de progression ou de recul. */
const RATE_GAP = 0.1

export function buildTrainingFollowUp(games: AnalyzedGame[], attempts: TrainingAttempt[]): ThemeFollowUp[] {
  const firstAttempt = new Map<string, number>()
  const attemptCount = new Map<string, number>()
  for (const attempt of attempts) {
    if (!(DIAGNOSTIC_THEME_IDS as string[]).includes(attempt.theme)) continue
    attemptCount.set(attempt.theme, (attemptCount.get(attempt.theme) ?? 0) + 1)
    const current = firstAttempt.get(attempt.theme)
    if (current === undefined || attempt.completedAt < current) firstAttempt.set(attempt.theme, attempt.completedAt)
  }

  const out: ThemeFollowUp[] = []
  for (const theme of DIAGNOSTIC_THEME_IDS) {
    const since = firstAttempt.get(theme)
    const count = attemptCount.get(theme) ?? 0
    if (since === undefined || count < MIN_ATTEMPTS) continue
    let missedBefore = 0
    let opportunitiesBefore = 0
    let missedAfter = 0
    let opportunitiesAfter = 0
    for (const game of skillDiagnosticsPerGame(games)) {
      const found = game.found[theme] ?? 0
      const missed = game.missed[theme] ?? 0
      const opportunities = found + missed
      const gameTime = +new Date(game.date)
      if (!Number.isFinite(gameTime)) continue
      if (gameTime < since) {
        missedBefore += missed
        opportunitiesBefore += opportunities
      } else {
        missedAfter += missed
        opportunitiesAfter += opportunities
      }
    }
    let verdict: FollowUpVerdict = 'insufficient'
    if (opportunitiesBefore >= MIN_OPPORTUNITIES && opportunitiesAfter >= MIN_OPPORTUNITIES) {
      const rateBefore = missedBefore / opportunitiesBefore
      const rateAfter = missedAfter / opportunitiesAfter
      if (rateAfter <= rateBefore - RATE_GAP) verdict = 'improving'
      else if (rateAfter >= rateBefore + RATE_GAP) verdict = 'declining'
      else verdict = 'stable'
    }
    out.push({ theme, attempts: count, trainedSince: since, missedBefore, opportunitiesBefore, missedAfter, opportunitiesAfter, verdict })
  }
  return out
}
