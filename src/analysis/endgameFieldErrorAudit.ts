import { isEligibleForFieldMetrics } from './endgameReviewConsensus'
import type { EndgameFieldCandidate } from './endgameFieldReview'
import { describeEndgamePosition, type EndgamePositionEvidence } from './endgamePositionEvidence'

export type EndgameErrorKind = 'false-positive' | 'false-negative'
export type EndgamePositionProfile =
  | 'bare-kings'
  | 'pawn-only'
  | 'rook-only'
  | 'bishop-only'
  | 'knight-only'
  | 'queen-present'
  | 'rook-and-minor'
  | 'bishop-and-knight'
  | 'other-mixed'

export interface EndgameFieldErrorExample {
  id: string
  fen: string
  playedSan?: string
  bestSan?: string
  lossCp?: number
  evidence: EndgamePositionEvidence
}

export interface EndgameFieldErrorGroup {
  theme: EndgameFieldCandidate['theme']
  errorKind: EndgameErrorKind
  positionProfile: EndgamePositionProfile
  sideToMove: 'white' | 'black'
  count: number
  examples: EndgameFieldErrorExample[]
}

function positionProfile(fen: string): EndgamePositionProfile | null {
  const placement = fen.split(' ')[0]
  const ranks = placement.split('/')
  if (ranks.length !== 8) return null
  const pieces: string[] = []
  for (const rank of ranks) {
    let files = 0
    for (const char of rank) {
      if (/^[1-8]$/.test(char)) files += Number(char)
      else if (/^[prnbqkPRNBQK]$/.test(char)) {
        files += 1
        if (char.toLowerCase() !== 'k') pieces.push(char.toLowerCase())
      } else return null
    }
    if (files !== 8) return null
  }
  const counts = (piece: string) => pieces.filter((item) => item === piece).length
  const rooks = counts('r')
  const bishops = counts('b')
  const knights = counts('n')
  const queens = counts('q')
  const minors = bishops + knights
  if (queens > 0) return 'queen-present'
  if (rooks > 0 && minors > 0) return 'rook-and-minor'
  if (rooks > 0 && bishops === 0 && knights === 0) return 'rook-only'
  if (bishops > 0 && knights > 0 && rooks === 0) return 'bishop-and-knight'
  if (bishops > 0 && knights === 0 && rooks === 0) return 'bishop-only'
  if (knights > 0 && bishops === 0 && rooks === 0) return 'knight-only'
  if (pieces.length === 0) return 'bare-kings'
  if (pieces.every((piece) => piece === 'p')) return 'pawn-only'
  return 'other-mixed'
}

/**
 * Stratifies adjudicated detector errors by material profile and side to move.
 * This is descriptive error triage, not a causal explanation of why a detector failed.
 */
export function calculateEndgameFieldErrorAudit(
  candidates: EndgameFieldCandidate[],
  examplesPerGroup = 3,
): EndgameFieldErrorGroup[] {
  if (!Number.isInteger(examplesPerGroup) || examplesPerGroup < 0 || examplesPerGroup > 20) {
    throw new Error('Le nombre d’exemples doit être compris entre 0 et 20.')
  }
  const groups = new Map<string, EndgameFieldErrorGroup>()
  for (const item of candidates) {
    if (!item.fieldConsensus || !isEligibleForFieldMetrics(item.fieldConsensus)) continue
    if (item.detectorPrediction === null) continue
    if (item.fieldConsensus.label === 'uncertain') continue
    const profile = positionProfile(item.fen)
    const sideToMove = item.fen.split(' ')[1]
    if (!profile || (sideToMove !== 'w' && sideToMove !== 'b')) continue
    const actual = item.fieldConsensus.label === 'positive'
    const errorKind: EndgameErrorKind | null = item.detectorPrediction && !actual
      ? 'false-positive'
      : !item.detectorPrediction && actual
        ? 'false-negative'
        : null
    if (!errorKind) continue
    const evidence = describeEndgamePosition(item.fen)
    if (!evidence) continue
    const side = sideToMove === 'w' ? 'white' : 'black'
    const key = [item.theme, errorKind, profile, side].join('|')
    const group = groups.get(key) ?? {
      theme: item.theme,
      errorKind,
      positionProfile: profile,
      sideToMove: side,
      count: 0,
      examples: [],
    }
    group.count += 1
    if (group.examples.length < examplesPerGroup) {
      group.examples.push({
        id: item.id,
        fen: item.fen,
        playedSan: item.playedSan,
        bestSan: item.bestSan,
        lossCp: item.lossCp,
        evidence,
      })
    }
    groups.set(key, group)
  }
  return [...groups.values()].sort((a, b) =>
    a.theme.localeCompare(b.theme)
    || a.errorKind.localeCompare(b.errorKind)
    || a.positionProfile.localeCompare(b.positionProfile)
    || a.sideToMove.localeCompare(b.sideToMove))
}
