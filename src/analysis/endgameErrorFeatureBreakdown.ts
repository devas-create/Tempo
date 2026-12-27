import { isEligibleForFieldMetrics } from './endgameReviewConsensus'
import type { EndgameFieldCandidate } from './endgameFieldReview'
import { describeEndgamePosition, type EndgamePositionEvidence } from './endgamePositionEvidence'
import type { EndgameErrorKind, EndgameFieldErrorExample } from './endgameFieldErrorAudit'

export type EndgameErrorFeature =
  | 'king-centralization'
  | 'side-to-move-king-mobility'
  | 'direct-opposition'
  | 'bishop-pair'
  | 'single-bishop-color-relation'

export interface EndgameErrorFeatureGroup {
  theme: EndgameFieldCandidate['theme']
  errorKind: EndgameErrorKind
  feature: EndgameErrorFeature
  value: string
  count: number
  examples: EndgameFieldErrorExample[]
}

function featureValues(evidence: EndgamePositionEvidence): Array<{ feature: EndgameErrorFeature; value: string }> {
  const whiteDistance = evidence.kings.white.centerDistance
  const blackDistance = evidence.kings.black.centerDistance
  const centralization = whiteDistance < blackDistance
    ? 'white-closer'
    : blackDistance < whiteDistance
      ? 'black-closer'
      : 'equal'
  const movingKing = evidence.kings[evidence.sideToMove]
  const mobility = movingKing.legalMoves
  const mobilityBand = mobility === null
    ? 'unavailable'
    : mobility <= 2
      ? '0-2'
      : mobility <= 5
        ? '3-5'
        : '6+'
  const values: Array<{ feature: EndgameErrorFeature; value: string }> = [
    { feature: 'king-centralization', value: centralization },
    { feature: 'side-to-move-king-mobility', value: mobilityBand },
    { feature: 'direct-opposition', value: evidence.directOpposition ? 'present' : 'not-detected' },
  ]
  if (evidence.bishopProfile) {
    const { white, black, singleBishopsOnOppositeColors, singleBishopsOnSameColor } = evidence.bishopProfile
    const pairValue = white.hasBishopPair && black.hasBishopPair ? 'both'
      : white.hasBishopPair ? 'white'
        : black.hasBishopPair ? 'black' : 'neither'
    values.push({ feature: 'bishop-pair', value: pairValue })
    values.push({ feature: 'single-bishop-color-relation', value: singleBishopsOnOppositeColors === true ? 'opposite'
      : singleBishopsOnSameColor === true ? 'same' : 'not-one-each' })
  }
  return values
}

/**
 * Adds independent, one-dimensional descriptive slices to adjudicated detector
 * errors. Values are observable FEN-derived features, not causal explanations.
 */
export function calculateEndgameErrorFeatureBreakdown(
  candidates: EndgameFieldCandidate[],
  examplesPerGroup = 2,
): EndgameErrorFeatureGroup[] {
  if (!Number.isInteger(examplesPerGroup) || examplesPerGroup < 0 || examplesPerGroup > 20) {
    throw new Error('Le nombre d’exemples doit être compris entre 0 et 20.')
  }
  const groups = new Map<string, EndgameErrorFeatureGroup>()
  for (const item of candidates) {
    if (!item.fieldConsensus || !isEligibleForFieldMetrics(item.fieldConsensus)) continue
    if (item.detectorPrediction === null || item.fieldConsensus.label === 'uncertain') continue
    const actual = item.fieldConsensus.label === 'positive'
    const errorKind: EndgameErrorKind | null = item.detectorPrediction && !actual
      ? 'false-positive'
      : !item.detectorPrediction && actual
        ? 'false-negative'
        : null
    if (!errorKind) continue
    const evidence = describeEndgamePosition(item.fen)
    if (!evidence) continue
    const example: EndgameFieldErrorExample = {
      id: item.id,
      fen: item.fen,
      playedSan: item.playedSan,
      bestSan: item.bestSan,
      lossCp: item.lossCp,
      evidence,
    }
    for (const { feature, value } of featureValues(evidence)) {
      const key = [item.theme, errorKind, feature, value].join('|')
      const group = groups.get(key) ?? {
        theme: item.theme,
        errorKind,
        feature,
        value,
        count: 0,
        examples: [],
      }
      group.count += 1
      if (group.examples.length < examplesPerGroup) group.examples.push(example)
      groups.set(key, group)
    }
  }
  return [...groups.values()].sort((a, b) =>
    a.theme.localeCompare(b.theme)
    || a.errorKind.localeCompare(b.errorKind)
    || a.feature.localeCompare(b.feature)
    || a.value.localeCompare(b.value))
}
