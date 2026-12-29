import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})

try {
  const { EVAL_THEMES, RELIABILITY_SAMPLE_SIZES } = await server.ssrLoadModule('/src/analysis/detectorEval.ts')
  const ids = EVAL_THEMES.map((theme) => theme.id)
  const angles = EVAL_THEMES.map((theme) => theme.angle)

  assert.equal(new Set(ids).size, ids.length, 'each detector theme must appear once')
  assert.equal(new Set(angles).size, angles.length, 'each Lichess angle must appear once')
  assert.ok(ids.length >= 6, 'keep a useful set of independently testable themes')
  for (const theme of EVAL_THEMES) {
    assert.ok(theme.angle.trim(), `missing Lichess angle for ${theme.id}`)
    assert.ok(theme.fr.trim() && theme.en.trim(), `missing bilingual label for ${theme.id}`)
    assert.ok(ids.includes(theme.id), `invalid theme id: ${theme.id}`)
  }
  assert.deepEqual([...RELIABILITY_SAMPLE_SIZES], [10, 20, 50, 100])
  assert.ok(RELIABILITY_SAMPLE_SIZES.every((size) => Number.isInteger(size) && size > 0))

  console.log(`Reliability configuration OK: ${ids.length} themes, sample sizes ${RELIABILITY_SAMPLE_SIZES.join(', ')}`)
} finally {
  await server.close()
}
