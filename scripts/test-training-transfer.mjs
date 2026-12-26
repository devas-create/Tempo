import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', optimizeDeps: { noDiscovery: true } })
let checks = 0
const check = (condition, message) => { checks += 1; assert.ok(condition, message) }
const equal = (actual, expected, message) => { checks += 1; assert.equal(actual, expected, message) }

try {
  const { summarizeTrainingTransfer } = await server.ssrLoadModule('/src/analysis/trainingTransfer.ts')
  const fen = '4k3/8/8/8/8/8/4R3/4K3 w - - 0 1'
  const game = (index, day, afterCp = 0) => ({
    id: 'game-' + index, opponent: 'test', color: 'white', result: 'draw',
    date: new Date(Date.UTC(2026, 0, day)).toISOString(), url: '', timeClass: 'rapid', errors: [],
    moves: Array.from({ length: 4 }, (_, move) => ({
      ply: move + 1, san: 'Ke2', beforeCp: 0, afterCp, fen,
    })),
  })
  const attempts = [1, 2, 3].map((n) => ({
    id: 'attempt-' + n, exerciseId: 'exercise-' + n, theme: 'endgame',
    outcome: 'independent', hintUsed: false, completedAt: Date.UTC(2026, 0, 15 + n),
    domain: 'endgame',
  }))
  const games = [
    ...Array.from({ length: 5 }, (_, i) => game('before-' + i, i + 1)),
    ...Array.from({ length: 5 }, (_, i) => game('after-' + i, 20 + i)),
  ]
  const result = summarizeTrainingTransfer(games, attempts)
  equal(result.length, 1, 'un domaine entraîné doit produire une mesure')
  equal(result[0].beforeGames, 5, 'la fenêtre avant doit prendre les cinq parties précédentes')
  equal(result[0].afterGames, 5, 'la fenêtre après doit prendre les cinq parties suivantes')
  equal(result[0].beforePositions, 20, 'la mesure avant compte les positions du domaine')
  equal(result[0].afterPositions, 20, 'la mesure après compte les positions du domaine')
  equal(result[0].status, 'stable', 'des scores identiques doivent rester stables')
  const tooFewAttempts = summarizeTrainingTransfer(games, attempts.slice(0, 2))
  equal(tooFewAttempts[0].status, 'insufficient', 'moins de trois exercices ne prouvent pas un transfert')
  const legacyAttempts = attempts.map(({ domain, ...attempt }) => attempt)
  equal(summarizeTrainingTransfer(games, legacyAttempts).length, 0, 'les anciennes tentatives sans domaine ne doivent pas être devinées')
  const noAfterGames = summarizeTrainingTransfer(games.slice(0, 5), attempts)
  equal(noAfterGames[0].status, 'insufficient', 'sans parties après entraînement, aucun transfert ne doit être annoncé')
  const improvingGames = [
    ...Array.from({ length: 5 }, (_, i) => game('weak-before-' + i, i + 1, -1000)),
    ...Array.from({ length: 5 }, (_, i) => game('strong-after-' + i, 20 + i, 0)),
  ]
  const improving = summarizeTrainingTransfer(improvingGames, attempts)
  equal(improving[0].status, 'improving', 'une amélioration mesurée supérieure au seuil doit être signalée')
  const decliningGames = [
    ...Array.from({ length: 5 }, (_, i) => game('strong-before-' + i, i + 1, 0)),
    ...Array.from({ length: 5 }, (_, i) => game('weak-after-' + i, 20 + i, -1000)),
  ]
  const declining = summarizeTrainingTransfer(decliningGames, attempts)
  equal(declining[0].status, 'declining', 'une baisse mesurée supérieure au seuil doit être signalée')
  const tacticalAttempts = attempts.map((attempt) => ({ ...attempt, domain: 'tactics' }))
  const tactics = summarizeTrainingTransfer(games, tacticalAttempts)
  equal(tactics[0].status, 'insufficient', 'aucun transfert tactique ne doit être prétendu sans mesure tactique dédiée')
  console.log('Training transfer checks: ' + checks + ' assertions passed')
} finally {
  await server.close()
}
