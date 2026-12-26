import type { TrainingRecommendation } from './trainingRecommendations'
import type { ThemeProgress } from '../data/trainingProgress'
import type { DomainKey } from './metrics'

/** Relie une position d'exercice au domaine réellement observable dans cette position. */
export function trainingDomainForExercise(category: string, fen?: string): DomainKey {
  if (category === 'fork' || category === 'double-check') return 'tactics'
  if (category === 'hanging-piece') return 'antiblunder'
  if (category === 'conversion') return 'conversion'
  if (category === 'recovery') return 'recovery'
  if (category === 'endgame') return 'endgame'
  if (category === 'opening') return 'opening'
  if (!fen) return 'antiblunder'

  const fields = fen.split(' ')
  const placement = fields[0]
  if (!placement || fields.length < 6) return 'antiblunder'
  const phaseWeight = [...placement].reduce((total, piece) => {
    switch (piece.toLowerCase()) {
      case 'q': return total + 4
      case 'r': return total + 2
      case 'b':
      case 'n': return total + 1
      default: return total
    }
  }, 0)
  const fullmove = Number(fields[5])
  if (!Number.isFinite(fullmove) || fullmove < 1) return 'antiblunder'
  const ply = (fullmove - 1) * 2 + (fields[1] === 'b' ? 1 : 0)
  if (phaseWeight <= 6) return 'endgame'
  if (phaseWeight >= 18 && ply < 20) return 'opening'
  return 'middlegame'
}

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
    // Une progression récente appelle de la consolidation, pas le même niveau
    // d'urgence qu'une difficulté qui stagne. Une régression reste un signal,
    // même si le taux récent demeure momentanément élevé.
    const exerciseTier = record && record.attempts >= 3 && rate !== null
      ? record.trend === 'improving'
        ? rate < 0.75 ? 3 : 4
        : record.trend === 'declining'
          ? rate < 0.5 ? 2 : 3
          : rate < 0.5 ? 2 : rate < 0.75 ? 3 : 4
      : 4
    const tier = recommendation?.confidence === 'recurring'
      ? 0
      : recommendation?.confidence === 'early-signal'
        ? 1
        : exerciseTier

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
