import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})

// Coup silencieux gagnant : Qd5 attaque deux pièces sans prise ni échec,
// la variante prend la tour (gain matériel prouvé par la ligne).
const QUIET_WIN_FEN = 'r6k/3n4/8/8/8/8/8/3Q2K1 w - - 19 20'
const QUIET_WIN_PV = ['d1d5', 'd7f8', 'd5a8']
// Variante qui ne gagne rien : pas un coup silencieux gagnant.
const NO_GAIN_FEN = '4k3/3n4/8/8/B7/8/8/4K3 w - - 10 20'
const NO_GAIN_PV = ['a4b5', 'e8d8']
// Même position gagnante mais au début de la partie : hors labo (ouvertures standard).
const EARLY_FEN = 'r6k/3n4/8/8/8/8/8/3Q2K1 w - - 1 2'

try {
  const { isQuietWinningMove } = await server.ssrLoadModule('/src/analysis/corpusLab.ts')
  const { rankTrainingThemes } = await server.ssrLoadModule('/src/analysis/trainingPlan.ts')
  const { buildTrainingRecommendations } = await server.ssrLoadModule('/src/analysis/trainingRecommendations.ts')
  const { detectSkillDiagnostics } = await server.ssrLoadModule('/src/analysis/skillDiagnostics.ts')

  // Étiquette moteur : vrai sur la fourchette silencieuse, faux sans gain ni trop tôt.
  assert.equal(isQuietWinningMove(QUIET_WIN_FEN, 'd1d5', QUIET_WIN_PV), true,
    'un coup calme dont la variante prend du matériel est un coup silencieux gagnant')
  assert.equal(isQuietWinningMove(NO_GAIN_FEN, 'a4b5', NO_GAIN_PV), false,
    'une variante qui ne gagne rien n’est pas un coup silencieux gagnant')
  assert.equal(isQuietWinningMove(EARLY_FEN, 'd1d5', QUIET_WIN_PV), false,
    'avant le cinquième coup, pas d’étiquette (ouvertures standard)')

  // Lien faiblesse : une recommandation « quiet-win » récurrente place la catégorie
  // en tête de priorité, comme n’importe quelle faiblesse récurrente.
  const quietWinRecommendation = {
    themeId: 'quiet-win',
    title: 'Jouer les coups silencieux gagnants',
    reason: '3 coups silencieux gagnants joués à côté.',
    practiceGoal: 'Chercher le coup calme qui gagne.',
    confidence: 'recurring',
    missed: 3,
    opportunities: 3,
    gamesWithMisses: 2,
    priority: 1,
  }
  const ranked = rankTrainingThemes(
    ['fork', 'quiet-win', 'endgame'],
    [quietWinRecommendation],
    [],
  )
  assert.equal(ranked[0].theme, 'quiet-win', 'la faiblesse récurrente coups silencieux passe en premier')
  assert.equal(ranked[0].tier, 0)

  // Régression : le détecteur géométrique « quiet-move » reste écarté des
  // recommandations ; la zone morte est couverte par l’étiquette moteur, pas par lui.
  const games = [{
    id: 'g1', opponent: 'test', color: 'white', result: 'win', date: '2026-01-01',
    url: '', timeClass: 'rapid', errors: [],
    moves: [{ ply: 12, san: 'Qd5', beforeCp: 30, afterCp: 30, fen: QUIET_WIN_FEN, bestUci: 'd1d5', bestPv: QUIET_WIN_PV, playedUci: 'd1e2' }],
  }]
  const recommendations = buildTrainingRecommendations(detectSkillDiagnostics(games))
  assert.ok(!recommendations.some((item) => item.themeId === 'quiet-move'),
    'le détecteur géométrique des coups silencieux reste hors recommandations')

  console.log('quiet-win exercises: all assertions passed')
} finally {
  await server.close()
}
