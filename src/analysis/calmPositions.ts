import { Chess } from 'chess.js'

export interface CalmCandidateLine {
  cp: number
  mate: number | null
  best: string
  pv: string[]
}

export interface CalmMoveSet {
  goodMoveUcis: string[]
  gapCp: number
}

/** A calm position must offer several legal, non-forcing choices. */
export function isCalmPosition(fen: string): boolean {
  try {
    const chess = new Chess(fen)
    return !chess.isCheck() && chess.moves({ verbose: true }).length >= 8
  } catch {
    return false
  }
}

/**
 * Keeps only engine-confirmed quiet moves close to the best score.
 * Scores are from the side-to-move perspective, as returned by UCI.
 */
export function findCalmMoveSet(
  fen: string,
  lines: CalmCandidateLine[] | undefined,
  depth: number | undefined,
  minDepth = 16,
  maxGapCp = 30,
): CalmMoveSet | undefined {
  if (!isCalmPosition(fen) || !Number.isFinite(depth) || (depth ?? 0) < minDepth || !lines || lines.length < 2) {
    return undefined
  }
  const chess = new Chess(fen)
  const first = lines[0]
  if (!Number.isFinite(first.cp) || first.mate !== null || !first.best || first.pv[0] !== first.best) return undefined

  const goodMoveUcis: string[] = []
  for (const line of lines) {
    if (!Number.isFinite(line.cp) || line.mate !== null || !line.best || line.pv[0] !== line.best) continue
    const gap = first.cp - line.cp
    if (gap < 0 || gap > maxGapCp || goodMoveUcis.includes(line.best)) continue
    try {
      const position = new Chess(fen)
      const move = position.move({
        from: line.best.slice(0, 2),
        to: line.best.slice(2, 4),
        promotion: line.best[4] || undefined,
      })
      if (!move || move.captured || move.promotion || position.isCheck()) continue
      goodMoveUcis.push(line.best)
    } catch {
      // Ignore malformed or illegal engine candidates.
    }
  }
  if (goodMoveUcis[0] !== first.best) return undefined
  return goodMoveUcis.length >= 2 ? { goodMoveUcis, gapCp: Math.max(0, first.cp - Math.min(...lines.filter((line) => goodMoveUcis.includes(line.best)).map((line) => line.cp))) } : undefined
}
