import { isEligibleForFieldMetrics } from './endgameReviewConsensus'
import type { EndgameFieldCandidate } from './endgameFieldReview'

export interface EndgameFieldConfusionMatrix {
  theme: EndgameFieldCandidate['theme']
  truePositive: number
  falsePositive: number
  falseNegative: number
  trueNegative: number
  eligible: number
  excludedNoPrediction: number
  pendingOrUnadjudicated: number
  precision: number | null
  recall: number | null
  specificity: number | null
  f1: number | null
}

function ratio(numerator: number, denominator: number): number | null {
  return denominator === 0 ? null : numerator / denominator
}

/**
 * Computes per-theme confusion matrices using only independently adjudicated
 * positive/negative labels. Uncertain, single-reviewer and pending records
 * never enter TP/FP/FN/TN.
 */
export function calculateEndgameFieldMetrics(
  candidates: EndgameFieldCandidate[],
): EndgameFieldConfusionMatrix[] {
  const themes = [...new Set(candidates.map((item) => item.theme))]
  return themes.sort().map((theme) => {
    const records = candidates.filter((item) => item.theme === theme)
    let truePositive = 0
    let falsePositive = 0
    let falseNegative = 0
    let trueNegative = 0
    let eligible = 0
    let excludedNoPrediction = 0
    let pendingOrUnadjudicated = 0

    for (const item of records) {
      if (!item.fieldConsensus || !isEligibleForFieldMetrics(item.fieldConsensus)) {
        pendingOrUnadjudicated += 1
        continue
      }
      if (item.detectorPrediction === null) {
        excludedNoPrediction += 1
        continue
      }
      eligible += 1
      const actual = item.fieldConsensus.label === 'positive'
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
      eligible,
      excludedNoPrediction,
      pendingOrUnadjudicated,
      precision,
      recall,
      specificity,
      f1,
    }
  })
}
