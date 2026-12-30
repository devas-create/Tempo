import { UNCERTAIN_THEMES, type SkillDiagnostic, type DiagnosticThemeId } from './skillDiagnostics'

export type RecommendationConfidence = 'recurring' | 'early-signal'

/** Thème de recommandation : un thème diagnostiqué, ou la forme exercice d'une zone morte validée par le moteur. */
export type RecommendationThemeId = DiagnosticThemeId | 'quiet-win'

export interface TrainingRecommendation {
  themeId: RecommendationThemeId
  title: string
  reason: string
  practiceGoal: string
  confidence: RecommendationConfidence
  missed: number
  opportunities: number
  gamesWithMisses: number
  priority: number
}

const themeCopy: Record<DiagnosticThemeId, {
  title: string
  practiceGoal: string
}> = {
  fork: {
    title: 'Repérer les fourchettes',
    practiceGoal: 'Avant chaque coup, cherche les pièces qui peuvent créer deux menaces en même temps.',
  },
  'double-check': {
    title: 'Calculer les échecs doubles',
    practiceGoal: 'Quand tu attaques le roi, vérifie si une découverte peut ajouter un second échec.',
  },
  'hanging-piece': {
    title: 'Protéger les pièces en prise',
    practiceGoal: 'Après avoir choisi un coup, vérifie quelles pièces deviennent attaquées et si elles sont réellement défendues.',
  },
  pin: {
    title: 'Créer des clouages',
    practiceGoal: 'Quand deux pièces adverses sont alignées, regarde ce qu’il y a derrière : roi ou pièce chère, et cherche le coup qui cloue.',
  },
  mate: {
    title: 'Voir les mats',
    practiceGoal: 'À chaque coup, passe en revue tous les échecs possibles : combien de cases de fuite reste-t-il au roi adverse ?',
  },
  promotion: {
    title: 'Réussir les promotions',
    practiceGoal: 'Quand un pion approche de la dernière rangée, compte les coups qui lui manquent et ceux de l’adversaire pour l’arrêter.',
  },
  'discovered-attack': {
    title: 'Jouer les attaques à la découverte',
    practiceGoal: 'Cherche une pièce qui en cache une autre (tour, fou, dame) : en la déplaçant avec une menace, tu en crées deux.',
  },
  skewer: {
    title: 'Repérer les enfilades',
    practiceGoal: 'Quand une pièce chère (roi, dame, tour) est alignée avec une pièce moins chère derrière, attaque-la : elle devra s’écarter et tu prendras l’autre.',
  },
  sacrifice: {
    title: 'Oser les sacrifices',
    practiceGoal: 'Quand le roi adverse est exposé, regarde les coups qui offrent une pièce : compte ce que tu gagnes derrière (mat, dame, attaque décisive) avant de dire non.',
  },
  attraction: {
    title: 'Repérer les attractions',
    practiceGoal: 'Quand tu offres une pièce, vérifie que sa capture ne laisse pas la pièce capturée vulnérable derrière.',
  },
  deflection: {
    title: 'Repérer les déviations',
    practiceGoal: 'Quand une pièce adverse défend une cible, vérifie si une attaque la force à quitter sa position de défense.',
  },
  'quiet-move': {
    title: 'Jouer les coups silencieux',
    practiceGoal: 'Cherche les coups ni échecs ni captures qui créent une menace concrète : une pièce adverse devient en prise.',
  },
  overload: {
    title: 'Détecter les pièces surchargées',
    practiceGoal: 'Quand une pièce défend plusieurs cibles attaquées, cherche le coup qui la détourne ou qui crée une menace supplémentaire.',
  },
  'trapped-piece': {
    title: 'Empêcher les pièces enfermées',
    practiceGoal: 'Avant de jouer, vérifie les pièces adverses proches du bord : attaquées et sans case de fuite sûre, elles peuvent être piégées.',
  },
}

/**
 * Transforme les signaux tactiques observés en axes d'entraînement concrets.
 * Les thèmes sans occasion manquée exploitable sont volontairement omis :
 * l'absence de détection ne prouve ni une force ni une faiblesse.
 */
export function buildTrainingRecommendations(
  diagnostics: SkillDiagnostic[],
): TrainingRecommendation[] {
  return diagnostics
    .filter((item) => item.missed > 0 && item.evidence !== 'insufficient' && !UNCERTAIN_THEMES.has(item.themeId))
    .map((item): TrainingRecommendation => {
      const copy = themeCopy[item.themeId]
      const recurring = item.evidence === 'recurring'
      const reason = recurring
        ? `${item.missed} occasions manquées dans ${item.gamesWithMisses} parties différentes.`
        : `${item.missed} occasion manquée observée ; il faut davantage de parties pour confirmer une tendance.`

      return {
        themeId: item.themeId,
        title: copy.title,
        reason,
        practiceGoal: copy.practiceGoal,
        confidence: recurring ? 'recurring' : 'early-signal',
        missed: item.missed,
        opportunities: item.opportunities,
        gamesWithMisses: item.gamesWithMisses,
        priority: recurring ? 1 : 2,
      }
    })
    .sort((a, b) => a.priority - b.priority || b.missed - a.missed)
}
