// Tests du bot adaptatif : rotation des défauts travaillés et niveau conseillé.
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

try {
  const adaptive = await server.ssrLoadModule('/src/analysis/adaptiveBots.ts')

  // 1. Rotation : chaque partie entraîne le défaut le moins travaillé des trois plus sévères.
  const weaknesses = ['fork', 'pin', 'skewer']
  equal(adaptive.pickAutoTheme(weaknesses, []), 'fork', 'première partie : le défaut le plus sévère')
  equal(adaptive.pickAutoTheme(weaknesses, [{ focus: 'fork' }]), 'pin', 'fork déjà entraîné : on passe au suivant')
  equal(adaptive.pickAutoTheme(weaknesses, [{ focus: 'fork' }, { focus: 'pin' }]), 'skewer', 'deux entraînés : le troisième sort')
  equal(adaptive.pickAutoTheme(weaknesses, [{ focus: 'fork' }, { focus: 'pin' }, { focus: 'skewer' }]), 'fork', 'cycle complet : on revient au premier')

  // 2. Les défauts hors du trio de tête ne sont jamais choisis, même jamais entraînés.
  equal(adaptive.pickAutoTheme(['fork', 'pin', 'skewer', 'mate'], [{ focus: 'fork' }, { focus: 'pin' }, { focus: 'skewer' }]), 'fork', 'le 4ᵉ défaut reste hors rotation')

  // 3. Les parties sans focus ne comptent pas comme de l'entraînement.
  equal(adaptive.pickAutoTheme(weaknesses, [{ focus: undefined }, { result: 'win' }]), 'fork', 'une partie sans focus ne bloque pas la rotation')

  // 4. Aucun défaut détecté : pas de cible.
  equal(adaptive.pickAutoTheme([], []), null, 'pas de faiblesse connue : pas de thème auto')

  // 5. Niveau conseillé avec une estimation du niveau réel.
  const botGame = (difficulty, result) => ({ id: String(Math.random()), createdAt: 0, playerColor: 'white', difficulty, result, pgn: '*', moves: [] })
  equal(adaptive.suggestBotLevel(1500, []), 'club', 'estimation 1500 : bot 1600 le plus proche')
  equal(adaptive.suggestBotLevel(1150, []), 'casual', 'estimation 1150 : bot 1200')
  equal(adaptive.suggestBotLevel(2400, []), 'strong', 'estimation 2400 : bot 2000, le plus fort')

  // 6. Deux victoires récentes au niveau conseillé : on propose un cran au-dessus.
  const winsAtClub = [botGame('club', 'win'), botGame('club', 'win'), botGame('beginner', 'loss')]
  equal(adaptive.suggestBotLevel(1500, winsAtClub), 'strong', 'victoires récentes en club : on monte d’un cran')

  // 7. Sans estimation, la règle historique sur les résultats s’applique.
  const historyWins = [botGame('beginner', 'win'), botGame('beginner', 'win')]
  equal(adaptive.suggestBotLevel(null, historyWins), 'casual', 'sans estimation : deux victoires en débutant proposent casual')
  equal(adaptive.suggestBotLevel(null, []), 'beginner', 'sans estimation ni partie : débutant')

  console.log(`${checks} assertions passed`)
} finally {
  await server.close()
}
