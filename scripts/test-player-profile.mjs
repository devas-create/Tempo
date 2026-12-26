import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', optimizeDeps: { noDiscovery: true } })
let checks = 0
const equal = (actual, expected, message) => { checks += 1; assert.equal(actual, expected, message) }

try {
  const { buildPlayerProfile } = await server.ssrLoadModule('/src/analysis/playerProfile.ts')
  const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

  const makeWindow = (prefix, firstDay, afterCp) => Array.from({ length: 10 }, (_, index) => ({
    id: prefix + '-' + index,
    opponent: 'test',
    color: 'white',
    result: 'draw',
    date: new Date(Date.UTC(2026, 0, firstDay + index)).toISOString(),
    url: '',
    timeClass: 'rapid',
    errors: [],
    moves: Array.from({ length: 2 }, (_, move) => ({
      ply: move + 1,
      san: 'e4',
      beforeCp: 0,
      afterCp,
      fen: startFen,
    })),
  }))

  const opening = (profile) => profile.skills.find((skill) => skill.key === 'opening')

  const lowButStable = buildPlayerProfile([
    ...makeWindow('old', 1, -1000),
    ...makeWindow('recent', 21, -1000),
  ])
  equal(opening(lowButStable).status, 'stable', 'un score bas mais stable ne doit pas être qualifié de faiblesse sans calibration')
  equal(lowButStable.trainingFocus.find((focus) => focus.key === 'opening')?.kind, 'maintain', 'un score bas stable reste suivi sans être présenté comme une faiblesse')

  const improving = buildPlayerProfile([
    ...makeWindow('old', 1, -1000),
    ...makeWindow('recent', 21, 0),
  ])
  equal(opening(improving).status, 'progressing', 'une amélioration doit être détectée par comparaison du même domaine')
  equal(improving.trainingFocus.find((focus) => focus.key === 'opening')?.kind, 'consolidate', 'une mesure en progrès doit être proposée à consolider')

  const declining = buildPlayerProfile([
    ...makeWindow('old', 1, 0),
    ...makeWindow('recent', 21, -1000),
  ])
  equal(opening(declining).status, 'declining', 'un recul doit être détecté sans lui attribuer une faiblesse absolue')
  equal(declining.trainingFocus.find((focus) => focus.key === 'opening')?.kind, 'target', 'un recul doit être proposé à vérifier, pas présenté comme une faiblesse confirmée')

  const insufficient = buildPlayerProfile(makeWindow('few', 1, 0).slice(0, 4))
  equal(opening(insufficient).status, 'insufficient', 'moins de cinq parties par période doit rester insuffisant')

  console.log('Player profile checks: ' + checks + ' assertions passed')
} finally {
  await server.close()
}
