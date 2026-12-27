import assert from 'node:assert/strict'
import { Chess } from 'chess.js'
import corpus from '../src/analysis/endgameFieldCorpus.json' with { type: 'json' }

const THEMES = new Set([
  'pawn-endgame', 'rook-endgame', 'bishop-endgame', 'knight-endgame',
  'queen-endgame', 'minor-endgame', 'opposition', 'king-activity',
  'zugzwang', 'rook-activity', 'pawn-race', 'fortress',
  'theoretical-endgame', 'conversion',
])

export function validateFieldRecord(record) {
  const errors = []
  if (!record || typeof record !== 'object' || Array.isArray(record)) return ['record must be an object']
  if (typeof record.id !== 'string' || !/^[a-z0-9][a-z0-9-]{2,79}$/.test(record.id)) errors.push('id must be a stable lowercase slug')
  if (record.source !== 'chesscom') errors.push('source must be chesscom')
  if (typeof record.gameFingerprint !== 'string' || !/^[a-f0-9]{64}$/.test(record.gameFingerprint)) errors.push('gameFingerprint must be a SHA-256 hex digest, not a username or URL')
  if (!Number.isInteger(record.ply) || record.ply < 1) errors.push('ply must be a positive integer')
  if (typeof record.fen !== 'string') errors.push('fen must be a string')
  else {
    try { new Chess(record.fen) } catch { errors.push('fen must be a valid chess position') }
  }
  if (!THEMES.has(record.theme)) errors.push('theme is not an allowed endgame diagnostic')
  if (!['white', 'black'].includes(record.side)) errors.push('side must be white or black')
  if (!['positive', 'negative', 'uncertain'].includes(record.label)) errors.push('label must be positive, negative, or uncertain')
  if (typeof record.rationale !== 'string' || record.rationale.trim().length < 20) errors.push('rationale must explain the chess judgement (at least 20 characters)')
  if (!['pending', 'reviewed', 'adjudicated'].includes(record.reviewStatus)) errors.push('reviewStatus must be pending, reviewed, or adjudicated')
  if (!Number.isInteger(record.reviewerCount) || record.reviewerCount < 0) errors.push('reviewerCount must be a non-negative integer')
  if (record.reviewStatus === 'reviewed' && record.reviewerCount < 1) errors.push('reviewed records need at least one reviewer')
  if (record.reviewStatus === 'adjudicated' && record.reviewerCount < 2) errors.push('adjudicated records need at least two reviewers')
  return errors
}

export function isEligibleForMetrics(record) {
  return validateFieldRecord(record).length === 0
    && record.reviewStatus === 'adjudicated'
    && (record.label === 'positive' || record.label === 'negative')
}

assert.equal(corpus.version, 1)
assert.ok(Array.isArray(corpus.records))
const ids = new Set()
for (const record of corpus.records) {
  const errors = validateFieldRecord(record)
  assert.deepEqual(errors, [], `invalid field corpus record ${record?.id ?? '(no id)'}: ${errors.join('; ')}`)
  assert.ok(!ids.has(record.id), `duplicate field corpus id: ${record.id}`)
  ids.add(record.id)
}

const example = {
  id: 'sample-rook-ending-01',
  source: 'chesscom',
  gameFingerprint: 'a'.repeat(64),
  ply: 84,
  fen: '8/8/8/8/4k3/8/4K3/4R3 w - - 0 1',
  theme: 'rook-endgame',
  side: 'white',
  label: 'positive',
  rationale: 'The position is a rook ending and the side to move has the relevant rook activity motif.',
  reviewStatus: 'adjudicated',
  reviewerCount: 2,
}
assert.deepEqual(validateFieldRecord(example), [])
assert.equal(isEligibleForMetrics(example), true)
assert.equal(isEligibleForMetrics({ ...example, reviewStatus: 'pending', reviewerCount: 0 }), false)
assert.equal(isEligibleForMetrics({ ...example, label: 'uncertain' }), false)
assert.ok(validateFieldRecord({ ...example, gameFingerprint: 'player-name' }).length > 0)
assert.ok(validateFieldRecord({ ...example, reviewStatus: 'adjudicated', reviewerCount: 1 }).length > 0)
assert.ok(validateFieldRecord({ ...example, fen: 'not a FEN' }).length > 0)

console.log(JSON.stringify({
  label: 'Chess.com field corpus contract; no real-world accuracy estimate',
  records: corpus.records.length,
  eligibleForMetrics: corpus.records.filter(isEligibleForMetrics).length,
  validation: 'passed',
}, null, 2))
