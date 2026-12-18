import type { TrainingRecommendation } from './trainingRecommendations'
import type { ThemeProgress } from '../data/trainingProgress'

export interface TrainingPriority {
  theme: string
  tier: number
  independentRate: number | null
  attempts: number
  missed: number
}

/**
 * Classe les thèmes d'exercices sans transformer un petit échantillon en diagnostic.
 * Les faiblesses tactiques confirmées passent d'abord, puis les signaux isolés.
 * Les résultats d'exercices n'influencent la priorité qu'après trois tentatives.
 */
export function rankTrainingThemes(
  themes: string[],
  recommendations: TrainingRecommendation[],
  progress: ThemeProgress[],
): TrainingPriority[] {
  const recommendationByTheme = new Map(recommendations.map((item) => [item.themeId, item]))
  const progressByTheme = new Map(progress.map((item) => [item.theme, item]))

  return [...new Set(themes)].map((theme): TrainingPriority => {
    const recommendation = recommendationByTheme.get(theme as TrainingRecommendation['themeId'])
    const record = progressByTheme.get(theme)
    // Un taux issu de moins de trois tentatives n'est pas une preuve :
    // il ne doit ni abaisser la priorité ni départager les thèmes.
    const rate = record && record.attempts >= 3
      ? record.recentIndependentRate ?? record.independent / record.attempts
      : null
    const tier = recommendation?.confidence === 'recurring'
      ? 0
      : recommendation?.confidence === 'early-signal'
        ? 1
        : record && record.attempts >= 3 && rate !== null && rate < 0.5
          ? 2
          : record && record.attempts >= 3 && rate !== null && rate < 0.75
            ? 3
            : 4

    return {
      theme,
      tier,
      independentRate: rate,
      attempts: record?.attempts ?? 0,
      missed: recommendation?.missed ?? 0,
    }
  }).sort((a, b) =>
    a.tier - b.tier
    || (a.independentRate ?? 1) - (b.independentRate ?? 1)
    || b.missed - a.missed
    || b.attempts - a.attempts
    || a.theme.localeCompare(b.theme),
  )
}
