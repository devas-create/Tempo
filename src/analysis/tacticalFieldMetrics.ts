import { isEligibleForFieldMetrics, type FieldReviewConsensus } from './endgameReviewConsensus'
import { DIAGNOSTIC_THEME_IDS, type DiagnosticThemeId } from './skillDiagnostics'

export interface TacticalFieldReference {
  id: string
  /** Stable pseudonymous group key; never a player name, URL, or raw game ID. */
  gameFingerprint: string
  theme: DiagnosticThemeId
  detectorPrediction: boolean | null
  fieldConsensus?: FieldReviewConsensus
}

export interface TacticalFieldConfusionMatrix {
  theme: DiagnosticThemeId
  truePositive: number
  falsePositive: number
  falseNegative: number
  trueNegative: number
  eligible: number
  games: number
  pendingOrUnadjudicated: number
  excludedNoPrediction: number
  precision: number | null
  recall: number | null
  specificity: number | null
  f1: number | null
}

function ratio(numerator: number, denominator: number): number | null {
  return denominator === 0 ? null : numerator / denominator
}

function validConsensus(value: unknown): value is FieldReviewConsensus {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const consensus = value as Partial<FieldReviewConsensus>
  return (consensus.reviewStatus === 'pending' || consensus.reviewStatus === 'reviewed' || consensus.reviewStatus === 'adjudicated')
    && (consensus.label === 'positive' || consensus.label === 'negative' || consensus.label === 'uncertain')
    && Number.isInteger(consensus.reviewerCount) && (consensus.reviewerCount ?? -1) >= 0
    && typeof consensus.rationale === 'string'
}

function validateReferences(value: unknown): asserts value is TacticalFieldReference[] {
  if (!Array.isArray(value)) throw new Error('Les références tactiques doivent être une liste.')
  const ids = new Set<string>()
  for (const item of value) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new Error('Une référence tactique est invalide.')
    }
    const record = item as Partial<TacticalFieldReference>
    if (typeof record.id !== 'string' || record.id.trim() === ''
      || typeof record.gameFingerprint !== 'string' || !/^[a-f0-9]{64}$/.test(record.gameFingerprint)
      || !DIAGNOSTIC_THEME_IDS.includes(record.theme as DiagnosticThemeId)
      || (record.detectorPrediction !== null && typeof record.detectorPrediction !== 'boolean')
      || (record.fieldConsensus !== undefined && !validConsensus(record.fieldConsensus))) {
      throw new Error('Une référence tactique contient des champs invalides.')
    }
    if (ids.has(record.id)) throw new Error(`Référence tactique dupliquée : ${record.id}`)
    ids.add(record.id)
  }
}

/**
 * Compare detector predictions only with independently adjudicated field labels.
 * The sampling unit remains a source game for reporting; these counts do not by
 * themselves imply representative sampling or calibrated detector reliability.
 */
export function calculateTacticalFieldMetrics(
  value: TacticalFieldReference[],
): TacticalFieldConfusionMatrix[] {
  validateReferences(value)
  const themes = [...new Set(value.map((item) => item.theme))].sort()

  return themes.map((theme) => {
    const records = value.filter((item) => item.theme === theme)
    let truePositive = 0
    let falsePositive = 0
    let falseNegative = 0
    let trueNegative = 0
    let excludedNoPrediction = 0
    let pendingOrUnadjudicated = 0
    const games = new Set<string>()

    for (const item of records) {
      const consensus = item.fieldConsensus
      if (!consensus || !isEligibleForFieldMetrics(consensus)) {
        pendingOrUnadjudicated += 1
        continue
      }
      if (item.detectorPrediction === null) {
        excludedNoPrediction += 1
        continue
      }

      games.add(item.gameFingerprint)
      const actual = consensus.label === 'positive'
      if (item.detectorPrediction && actual) truePositive += 1
      else if (item.detectorPrediction && !actual) falsePositive += 1
      else if (!item.detectorPrediction && actual) falseNegative += 1
      else trueNegative += 1
    }

    const precision = ratio(truePositive, truePositive + falsePositive)
    const recall = ratio(truePositive, truePositive + falseNegative)
    const specificity = ratio(trueNegative, trueNegative + falsePositive)
    const f1 = precision === null || recall === null || precision + recall === 0
      ? null
      : 2 * precision * recall / (precision + recall)

    return {
      theme,
      truePositive,
      falsePositive,
      falseNegative,
      trueNegative,
      eligible: truePositive + falsePositive + falseNegative + trueNegative,
      games: games.size,
      pendingOrUnadjudicated,
      excludedNoPrediction,
      precision,
      recall,
      specificity,
      f1,
    }
  })
}
