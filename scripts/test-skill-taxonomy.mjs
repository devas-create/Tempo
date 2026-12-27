import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})

try {
  const { skillFamilies, skillThemes, getSkillTheme, getThemesByFamily } =
    await server.ssrLoadModule('/src/analysis/skillTaxonomy.ts')

  const ids = skillThemes.map((theme) => theme.id)
  assert.equal(new Set(ids).size, ids.length, 'theme IDs must be unique')

  for (const theme of skillThemes) {
    assert.ok(skillFamilies.some((family) => family.id === theme.family), `unknown family for ${theme.id}`)
    assert.ok(theme.label.fr.trim() && theme.label.en.trim(), `missing label for ${theme.id}`)
    assert.ok(theme.description.fr.trim() && theme.description.en.trim(), `missing description for ${theme.id}`)
    assert.ok(['planned', 'partial', 'implemented'].includes(theme.availability), `invalid availability for ${theme.id}`)
  }

  const expectedEndgames = [
    'pawn-endgame', 'rook-endgame', 'bishop-endgame', 'knight-endgame',
    'queen-endgame', 'rook-and-pawn-endgame', 'opposite-colored-bishops',
    'opposition', 'zugzwang', 'king-activity', 'rook-activity',
    'pawn-race', 'fortress', 'theoretical-endgame',
  ]
  const partialEndgames = new Set([
    'pawn-endgame', 'rook-endgame', 'bishop-endgame', 'knight-endgame',
    'queen-endgame', 'opposition', 'king-activity', 'opposite-colored-bishops',
  ])
  for (const id of expectedEndgames) {
    assert.equal(getSkillTheme(id)?.family, 'endgames', `${id} must be an endgame theme`)
    const expectedAvailability = partialEndgames.has(id) ? 'partial' : 'planned'
    assert.equal(
      getSkillTheme(id)?.availability,
      expectedAvailability,
      `${id} must accurately reflect whether a validated partial detector exists`,
    )
  }

  assert.equal(getSkillTheme('winning-conversion')?.family, 'conversion')
  assert.equal(getSkillTheme('prophylaxis')?.family, 'defense')
  assert.equal(getSkillTheme('outpost')?.family, 'position')
  assert.ok(getThemesByFamily('endgames').length >= expectedEndgames.length)

  console.log(`Taxonomy OK: ${skillThemes.length} themes across ${skillFamilies.length} families`)
} finally {
  await server.close()
}
