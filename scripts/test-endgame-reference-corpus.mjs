import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})

function metrics(cases, expectedPositive, predictedPositive) {
  let tp = 0, fp = 0, fn = 0, tn = 0
  for (const item of cases) {
    const expected = expectedPositive(item.expected)
    const predicted = predictedPositive(item.actual)
    if (expected && predicted) tp += 1
    else if (!expected && predicted) fp += 1
    else if (expected && !predicted) fn += 1
    else tn += 1
  }
  const ratio = (a, b) => b === 0 ? null : a / b
  const precision = ratio(tp, tp + fp)
  const recall = ratio(tp, tp + fn)
  const specificity = ratio(tn, tn + fp)
  const f1 = precision === null || recall === null || precision + recall === 0
    ? null
    : 2 * precision * recall / (precision + recall)
  return { tp, fp, fn, tn, precision, recall, specificity, f1 }
}

try {
  const { classifyEndgame, detectDirectOpposition } =
    await server.ssrLoadModule('/src/analysis/endgameAnalysis.ts')
  const corpus = (await server.ssrLoadModule('/src/analysis/endgameReferenceCorpus.json')).default

  assert.equal(corpus.version, 1)
  assert.ok(corpus.provenance.includes('synthetic'))
  assert.ok(corpus.classification.length >= 5)
  assert.ok(corpus.opposition.length >= 4)

  const classificationResults = corpus.classification.map((item) => {
    const actual = classifyEndgame(item.fen)?.type ?? null
    assert.equal(actual, item.expected, `classification fixture ${item.id}: ${item.rationale}`)
    return { ...item, actual }
  })

  const classes = [...new Set(corpus.classification.map((item) => item.expected).filter(Boolean))]
  const classificationMetrics = {}
  for (const theme of classes) {
    classificationMetrics[theme] = metrics(
      classificationResults,
      (expected) => expected === theme,
      (actual) => actual === theme,
    )
  }

  const oppositionResults = corpus.opposition.map((item) => {
    const actual = detectDirectOpposition(item.fen) !== null
    assert.equal(actual, item.expected, `opposition fixture ${item.id}: ${item.rationale}`)
    return { ...item, actual }
  })
  const oppositionMetrics = metrics(
    oppositionResults,
    (expected) => expected === true,
    (actual) => actual === true,
  )

  console.log(JSON.stringify({
    label: 'synthetic regression corpus only; not a real-world accuracy estimate',
    classification: classificationMetrics,
    directOpposition: oppositionMetrics,
    sampleSizes: {
      classification: classificationResults.length,
      opposition: oppositionResults.length,
    },
  }, null, 2))
} finally {
  await server.close()
}
