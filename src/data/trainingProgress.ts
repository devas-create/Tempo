export type TrainingOutcome = 'independent' | 'assisted' | 'solution'

export interface TrainingAttempt {
  id: string
  exerciseId: string
  theme: string
  outcome: TrainingOutcome
  hintUsed: boolean
  completedAt: number
}

export interface ThemeProgress {
  theme: string
  attempts: number
  independent: number
  assisted: number
  solutionsShown: number
  hintsUsed: number
  recentIndependentRate: number | null
  previousIndependentRate: number | null
  trend: 'improving' | 'stable' | 'declining' | 'insufficient'
}

const STORAGE_KEY = 'tempo.training-progress'
const MAX_ATTEMPTS = 500
const WINDOW_SIZE = 10
const MIN_WINDOW_SAMPLE = 5

function isAttempt(value: unknown): value is TrainingAttempt {
  if (!value || typeof value !== 'object') return false
  const item = value as Partial<TrainingAttempt>
  return typeof item.id === 'string'
    && typeof item.exerciseId === 'string'
    && typeof item.theme === 'string'
    && (item.outcome === 'independent' || item.outcome === 'assisted' || item.outcome === 'solution')
    && typeof item.hintUsed === 'boolean'
    && typeof item.completedAt === 'number'
    && Number.isFinite(item.completedAt)
}

/** Lit uniquement les résultats d'entraînement valides, conservés localement. */
export function loadTrainingAttempts(): TrainingAttempt[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isAttempt).slice(-MAX_ATTEMPTS)
  } catch {
    return []
  }
}

/** Enregistre une fin d'exercice, sans transmettre les données hors de l'appareil. */
export function recordTrainingAttempt(
  attempt: Omit<TrainingAttempt, 'id' | 'completedAt'>,
): void {
  try {
    const attempts = loadTrainingAttempts()
    attempts.push({
      ...attempt,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
      completedAt: Date.now(),
    })
    localStorage.setItem(STORAGE_KEY, JSON.stringify(attempts.slice(-MAX_ATTEMPTS)))
  } catch {
    // Le suivi est facultatif : un stockage indisponible ne bloque jamais l'exercice.
  }
}

function independentRate(attempts: TrainingAttempt[]): number {
  return attempts.filter((item) => item.outcome === 'independent').length / attempts.length
}

/**
 * Compare les dix dernières tentatives aux dix précédentes.
 * Aucun progrès n'est annoncé tant que chaque fenêtre ne contient pas cinq résultats.
 */
export function summarizeTrainingProgress(
  attempts: TrainingAttempt[] = loadTrainingAttempts(),
): ThemeProgress[] {
  const themes = [...new Set(attempts.map((item) => item.theme))]
  return themes.map((theme) => {
    const ordered = attempts
      .filter((item) => item.theme === theme)
      .sort((a, b) => a.completedAt - b.completedAt)
    const recent = ordered.slice(-WINDOW_SIZE)
    const previous = ordered.slice(-WINDOW_SIZE * 2, -WINDOW_SIZE)
    const recentRate = recent.length >= MIN_WINDOW_SAMPLE ? independentRate(recent) : null
    const previousRate = previous.length >= MIN_WINDOW_SAMPLE ? independentRate(previous) : null
    let trend: ThemeProgress['trend'] = 'insufficient'
    if (recentRate !== null && previousRate !== null) {
      const difference = recentRate - previousRate
      trend = difference >= 0.1 ? 'improving' : difference <= -0.1 ? 'declining' : 'stable'
    }
    return {
      theme,
      attempts: ordered.length,
      independent: ordered.filter((item) => item.outcome === 'independent').length,
      assisted: ordered.filter((item) => item.outcome === 'assisted').length,
      solutionsShown: ordered.filter((item) => item.outcome === 'solution').length,
      hintsUsed: ordered.filter((item) => item.hintUsed).length,
      recentIndependentRate: recentRate,
      previousIndependentRate: previousRate,
      trend,
    }
  })
}
