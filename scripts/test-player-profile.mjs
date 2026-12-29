import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', optimizeDeps: { noDiscovery: true } })
let checks = 0
const equal = (actual, expected, message) => { checks += 1; assert.equal(actual, expected, message) }

try {
  const { buildPlayerProfile } = await server.ssrLoadModule('/src/analysis/playerProfile.ts')
  const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

  // afterCp / theirCp peuvent dépendre de la partie, pour simuler la dispersion réelle.
  const makeWindow = (prefix, firstDay, afterCp, { size = 20, id = 'tempo-v5', theirCp = null } = {}) =>
    Array.from({ length: size }, (_, index) => {
      const cp = typeof afterCp === 'function' ? afterCp(index) : afterCp
      const mine = Array.from({ length: 3 }, (_, move) => ({
        ply: move * 2, color: 'white', san: 'e4', beforeCp: 0, afterCp: cp, fen: startFen,
      }))
      const theirs = theirCp === null ? [] : mine.map((move) => ({ ...move, ply: move.ply + 1, color: 'black', afterCp: theirCp }))
      return {
        id: prefix + '-' + index, opponent: 'test', color: 'white', result: 'draw',
        date: new Date(Date.UTC(2026, 0, firstDay + index)).toISOString(), url: '', timeClass: 'rapid',
        analysisProfile: { id }, errors: [], moves: mine, allMoves: [...mine, ...theirs],
      }
    })

  const opening = (profile) => profile.skills.find((skill) => skill.key === 'opening')
  const focus = (profile) => profile.trainingFocus.find((item) => item.key === 'opening')
  const two = (before, after, options) => buildPlayerProfile([
    ...makeWindow('old', 1, before, options), ...makeWindow('recent', 101, after, options),
  ])

  const lowButStable = two(-300, -300)
  equal(opening(lowButStable).status, 'stable', 'un score bas mais stable n’est pas un recul')
  equal(focus(lowButStable).kind, 'maintain', 'et ne devient pas une priorité')

  const improving = two(-300, 0)
  equal(opening(improving).status, 'progressing', 'une nette amélioration est annoncée')
  equal(focus(improving).kind, 'consolidate', 'et proposée à consolider')

  const declining = two(0, -300)
  equal(opening(declining).status, 'declining', 'un net recul est annoncé')
  equal(focus(declining).cause, 'declining', 'et devient une priorité')

  // Des parties très inégales : un écart de quelques points entre les périodes reste du hasard.
  const noisy = two((i) => (i % 2 ? -400 : 0), (i) => (i % 2 || i === 0 ? -400 : 0))
  equal(opening(noisy).status, 'stable', 'un petit écart sur des parties dispersées n’est pas annoncé')
  equal(opening(noisy).change < 0, true, 'même si la moyenne a baissé')

  const behind = two(-300, -300, { theirCp: 0 })
  equal(opening(behind).behind, true, 'un retard net sur les adversaires est repéré')
  equal(focus(behind).cause, 'behind', 'et devient une priorité même sans recul')

  equal(opening(two(0, -300, { size: 14 })).status, 'insufficient', 'moins de quinze parties par période : pas d’annonce')
  equal(opening(two(0, -300, { size: 15 })).status, 'declining', 'quinze parties suffisent si l’écart est net')

  // Analyses rapides écartées : un écart venu du moteur ne doit pas passer pour un progrès.
  const mixed = buildPlayerProfile([
    ...makeWindow('quick', 1, -300, { id: 'tempo-v3' }), ...makeWindow('checked', 101, 0),
  ])
  equal(mixed.analyzedGames, 20, 'seules les parties vérifiées comptent')
  equal(opening(mixed).status, 'insufficient', 'une seule période vérifiée ne permet aucune tendance')

  const long = buildPlayerProfile([...makeWindow('a', 1, 0, { size: 80 }), ...makeWindow('b', 101, 0, { size: 80 })])
  equal(long.recentGames, 50, 'une période compte au plus cinquante parties')

  console.log('Player profile checks: ' + checks + ' assertions passed')
} finally {
  await server.close()
}
