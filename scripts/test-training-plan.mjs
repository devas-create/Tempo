import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})
let checks = 0
const equal = (actual, expected, message) => {
  checks += 1
  assert.equal(actual, expected, message)
}
const check = (condition, message) => {
  checks += 1
  assert.ok(condition, message)
}

try {
  const { rankTrainingThemes, trainingDomainForExercise } = await server.ssrLoadModule('/src/analysis/trainingPlan.ts')
  equal(trainingDomainForExercise('fork', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'), 'tactics', 'une fourchette doit alimenter le domaine tactique')
  equal(trainingDomainForExercise('hanging-piece', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'), 'antiblunder', 'une pièce en prise doit alimenter la prévention des erreurs')
  equal(trainingDomainForExercise('conversion', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'), 'conversion', 'un exercice de conversion doit alimenter le domaine conversion')
  equal(trainingDomainForExercise('recovery', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'), 'recovery', 'un exercice de récupération doit alimenter le domaine récupération')
  equal(trainingDomainForExercise('blunder', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'), 'opening', 'une erreur en ouverture doit suivre la priorité de ce domaine')
  equal(trainingDomainForExercise('mistake', '4k3/8/8/8/8/8/4R3/4K3 w - - 0 1'), 'endgame', 'une erreur en finale doit suivre la priorité de ce domaine')
  equal(trainingDomainForExercise('blunder', undefined), 'antiblunder', 'une position historique sans FEN doit garder un repli explicite')

  const recommendation = (themeId, confidence, missed = 1) => ({
    themeId,
    title: themeId,
    reason: '',
    practiceGoal: '',
    confidence,
    missed,
    opportunities: missed,
    gamesWithMisses: missed,
    priority: confidence === 'recurring' ? 1 : 2,
  })
  const progress = (theme, attempts, independent, recentIndependentRate = null, trend = 'insufficient') => ({
    theme,
    attempts,
    independent,
    assisted: 0,
    solutionsShown: attempts - independent,
    hintsUsed: 0,
    recentIndependentRate,
    previousIndependentRate: null,
    trend,
  })

  const ranked = rankTrainingThemes(
    ['fork', 'double-check', 'blunder', 'mistake', 'hanging-piece'],
    [
      recommendation('fork', 'early-signal', 1),
      recommendation('double-check', 'recurring', 4),
    ],
    [
      progress('blunder', 4, 1),
      progress('mistake', 5, 3),
      progress('hanging-piece', 2, 0),
    ],
  )
  equal(ranked[0].theme, 'double-check', 'une faiblesse tactique récurrente doit rester prioritaire')
  equal(ranked[1].theme, 'fork', 'un signal tactique isolé doit précéder les seules difficultés d’exercice')
  equal(ranked[2].theme, 'blunder', 'un faible taux de réussite après trois essais doit déclencher du renforcement')
  equal(ranked[3].theme, 'mistake', 'un taux autonome moyen doit rester derrière les thèmes plus difficiles')
  equal(ranked[4].theme, 'hanging-piece', 'moins de trois tentatives ne doivent pas influencer la priorité')
  equal(ranked[2].tier, 2, 'un taux autonome inférieur à 50 % doit déclencher le niveau de renforcement fort')
  equal(ranked[3].tier, 3, 'un taux autonome inférieur à 75 % doit déclencher un renforcement modéré')
  equal(ranked[4].tier, 4, 'un petit échantillon doit rester neutre')
  equal(ranked[4].independentRate, null, 'un taux calculé sur moins de trois tentatives ne doit pas servir au classement')

  const recentBeatsLifetime = rankTrainingThemes(
    ['fork', 'pin'],
    [],
    [
      progress('fork', 20, 15, 0.2),
      progress('pin', 20, 8, 0.8),
    ],
  )
  equal(recentBeatsLifetime[0].theme, 'fork', 'les dix dernières tentatives doivent primer sur la moyenne historique')
  equal(recentBeatsLifetime[0].independentRate, 0.2, 'le taux récent doit être utilisé quand il est disponible')

  const noAttempts = rankTrainingThemes(['fork', 'pin'], [], [])
  equal(noAttempts[0].tier, 4, 'sans résultats, les thèmes restent neutres')
  equal(noAttempts[1].tier, 4, 'sans résultats, aucun thème ne doit être artificiellement pénalisé')

  const stableOrder = rankTrainingThemes(
    ['pin', 'fork', 'pin', 'fork'],
    [],
    [progress('fork', 3, 1), progress('pin', 3, 1)],
  )
  equal(stableOrder.length, 2, 'les thèmes doivent être dédupliqués')
  equal(stableOrder[0].theme, 'fork', 'les égalités doivent être départagées de façon déterministe')

  const enoughIndependent = rankTrainingThemes(
    ['fork'],
    [],
    [progress('fork', 10, 9, 0.9)],
  )
  equal(enoughIndependent[0].tier, 4, 'une bonne autonomie récente ne doit pas créer une priorité artificielle')

  const improvingDespiteLowRate = rankTrainingThemes(
    ['fork'],
    [],
    [progress('fork', 20, 7, 0.4, 'improving')],
  )
  equal(improvingDespiteLowRate[0].tier, 3, 'une compétence en progrès doit être consolidée plutôt que classée comme faiblesse forte')

  const decliningDespiteHighRate = rankTrainingThemes(
    ['pin'],
    [],
    [progress('pin', 20, 16, 0.8, 'declining')],
  )
  equal(decliningDespiteHighRate[0].tier, 3, 'une régression récente doit rester visible même avec un taux encore élevé')

  const stableLowRate = rankTrainingThemes(
    ['mate'],
    [],
    [progress('mate', 20, 7, 0.4, 'stable')],
  )
  equal(stableLowRate[0].tier, 2, 'une difficulté stable et faible doit garder une priorité de renforcement forte')

  const recurringDespiteHighSuccess = rankTrainingThemes(
    ['fork'],
    [recommendation('fork', 'recurring', 3)],
    [progress('fork', 10, 9, 0.9)],
  )
  equal(recurringDespiteHighSuccess[0].tier, 0, 'un diagnostic récurrent issu des parties ne doit pas être effacé par les exercices réussis')

  console.log(`Training plan regression checks: ${checks} assertions passed`)
} finally {
  await server.close()
}
