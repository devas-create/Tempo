import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})

try {
  const { DIAGNOSTIC_THEME_IDS } = await server.ssrLoadModule('/src/analysis/skillDiagnostics.ts')
  const { skillThemes, getSkillTheme } = await server.ssrLoadModule('/src/analysis/skillTaxonomy.ts')
  const { EVAL_THEMES } = await server.ssrLoadModule('/src/analysis/detectorEval.ts')

  // Chaque theme de diagnostic doit exister dans la taxonomie.
  const taxonomyIds = new Set(skillThemes.map((theme) => theme.id))
  for (const id of DIAGNOSTIC_THEME_IDS) {
    assert.ok(taxonomyIds.has(id), `theme de diagnostic absent de la taxonomie : ${id}`)
    assert.ok(getSkillTheme(id), `getSkillTheme doit trouver ${id}`)
  }

  // Uniques et valides.
  assert.equal(new Set(DIAGNOSTIC_THEME_IDS).size, DIAGNOSTIC_THEME_IDS.length, 'ids de diagnostic uniques')
  assert.equal(new Set(skillThemes.map((theme) => theme.id)).size, skillThemes.length, 'ids de taxonomie uniques')
  for (const theme of skillThemes) {
    assert.ok(['planned', 'partial', 'implemented'].includes(theme.availability), `availability invalide : ${theme.id}`)
    assert.ok(theme.label.fr && theme.label.en, `labels bilingues requis : ${theme.id}`)
  }

  // Le lab de fiabilité ne référence que des themes de diagnostic réels,
  // avec des angles Lichess uniques et des labels bilingues.
  const evalIds = EVAL_THEMES.map((theme) => theme.id)
  const evalAngles = EVAL_THEMES.map((theme) => theme.angle)
  assert.equal(new Set(evalIds).size, evalIds.length, 'angles de eval uniques')
  assert.equal(new Set(evalAngles).size, evalAngles.length, 'angles Lichess uniques')
  for (const theme of EVAL_THEMES) {
    assert.ok(DIAGNOSTIC_THEME_IDS.includes(theme.id), `theme de eval absent des diagnostics : ${theme.id}`)
    assert.ok(theme.angle.trim(), `angle Lichess requis : ${theme.id}`)
    assert.ok(theme.fr.trim() && theme.en.trim(), `labels bilingues requis : ${theme.id}`)
  }

  // Les themes récents doivent être enregistrés partout où il faut.
  const { LICHESS_ANGLE, themeForAngle } = await server.ssrLoadModule('/src/analysis/puzzleSelection.ts')
  for (const [theme, angle] of [['attraction', 'attraction'], ['quiet-move', 'quietMove'], ['trapped-piece', 'trappedPiece']]) {
    assert.equal(LICHESS_ANGLE[theme], angle, `${theme} doit être relié à son angle Lichess`)
    assert.equal(themeForAngle(angle), theme, `${angle} doit retrouver le thème Tempo`)
  }
  for (const id of ['trapped-piece', 'overload', 'quiet-move', 'deflection']) {
    assert.ok(DIAGNOSTIC_THEME_IDS.includes(id), `${id} doit être dans les diagnostics`)
    assert.ok(taxonomyIds.has(id), `${id} doit être dans la taxonomie`)
  }

  console.log(`taxonomy consistency: ${DIAGNOSTIC_THEME_IDS.length} diagnostic themes, ${EVAL_THEMES.length} eval themes OK`)
} finally {
  await server.close()
}
