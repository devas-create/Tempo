export type RookReferenceLabel = 'positive' | 'negative' | 'ambiguous'
export type RookAdjudicationStatus = 'adjudicated' | 'pending'

export interface RookEndgameEvaluationRecord {
  id: string
  family: string
  referenceLabel: RookReferenceLabel
  adjudicationStatus: RookAdjudicationStatus
  prediction: boolean | null
}

export interface RookEndgameFamilyMetrics {
  family: string
  truePositive: number
  falsePositive: number
  falseNegative: number
  trueNegative: number
  eligible: number
  adjudicated: number
  excludedNoPrediction: number
  excludedAmbiguous: number
  pendingOrUnadjudicated: number
  coverage: number | null
  precision: number | null
  recall: number | null
  specificity: number | null
  accuracy: number | null
  f1: number | null
}

function ratio(numerator: number, denominator: number): number | null {
  return denominator === 0 ? null : numerator / denominator
}

/**
 * Computes separate confusion matrices for each rook-endgame motif family.
 * Only independently adjudicated positive/negative references with a concrete
 * detector prediction enter TP/FP/FN/TN. Ambiguous, pending and unpredicted
 * positions remain visible as exclusions rather than being silently discarded.
 */
export function calculateRookEndgameFamilyMetrics(
  records: RookEndgameEvaluationRecord[],
): RookEndgameFamilyMetrics[] {
  const families = [...new Set(records.map((record) => record.family))].sort()
  return families.map((family) => {
    const group = records.filter((record) => record.family === family)
    let truePositive = 0
    let falsePositive = 0
    let falseNegative = 0
    let trueNegative = 0
    let adjudicated = 0
    let excludedNoPrediction = 0
    let excludedAmbiguous = 0
    let pendingOrUnadjudicated = 0

    for (const record of group) {
      if (record.adjudicationStatus !== 'adjudicated') {
        pendingOrUnadjudicated += 1
        continue
      }
      if (record.referenceLabel === 'ambiguous') {
        excludedAmbiguous += 1
        continue
      }
      adjudicated += 1
      if (record.prediction === null) {
        excludedNoPrediction += 1
        continue
      }
      const actual = record.referenceLabel === 'positive'
      if (record.prediction && actual) truePositive += 1
      else if (record.prediction && !actual) falsePositive += 1
      else if (!record.prediction && actual) falseNegative += 1
      else trueNegative += 1
    }

    const eligible = truePositive + falsePositive + falseNegative + trueNegative
    const precision = ratio(truePositive, truePositive + falsePositive)
    const recall = ratio(truePositive, truePositive + falseNegative)
    const specificity = ratio(trueNegative, trueNegative + falsePositive)
    const accuracy = ratio(truePositive + trueNegative, eligible)
    const f1 = precision === null || recall === null || precision + recall === 0
      ? null
      : 2 * precision * recall / (precision + recall)

    return {
      family,
      truePositive,
      falsePositive,
      falseNegative,
      trueNegative,
      eligible,
      adjudicated,
      excludedNoPrediction,
      excludedAmbiguous,
      pendingOrUnadjudicated,
      coverage: ratio(eligible, adjudicated),
      precision,
      recall,
      specificity,
      accuracy,
      f1,
    }
  })
}
