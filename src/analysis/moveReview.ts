import { Chess } from 'chess.js'
import { classifyDrop, type ErrorCategory } from '../chess/parse'
import { winPercent } from './metrics'

export interface MoveReview {
  ply: number
  color: 'white' | 'black'
  san: string
  fen: string
  beforeCp: number
  afterCp: number
  lossCp: number
  dropWinPct: number
  category: ErrorCategory | null
  playedUci?: string
  bestUci?: string
  bestSan?: string
  bestPv?: string[]
  bestMate: number | null
  afterMate: number | null
}

export interface MovePositionAnalysis {
  cp: number // évaluation absolue, du point de vue des Blancs
  turn: 'w' | 'b'
  best?: string
  pv?: string[]
  mate: number | null // score Stockfish du point de vue du camp au trait
}

/** Construit une fiche fiable pour chaque demi-coup, quel que soit le camp du joueur. */
export function buildMoveReviews(
  sans: string[],
  fens: string[],
  positions: MovePositionAnalysis[],
  maxPvPlies = 10,
): MoveReview[] {
  if (fens.length !== sans.length + 1 || positions.length !== fens.length) {
    throw new Error('inconsistent game analysis')
  }

  return sans.map((san, ply) => {
    const before = positions[ply]
    const after = positions[ply + 1]
    const color = before.turn === 'w' ? 'white' : 'black'
    const sign = color === 'white' ? 1 : -1
    const beforeMine = before.cp * sign
    const afterMine = after.cp * sign
    const dropWinPct = Math.max(0, winPercent(beforeMine) - winPercent(afterMine))
    const lossCp = beforeMine - afterMine
    const bestUci = before.best
    let bestSan: string | undefined
    let playedUci: string | undefined

    try {
      const chess = new Chess(fens[ply])
      const played = chess.move(san)
      if (played) playedUci = played.from + played.to + (played.promotion ?? '')
    } catch {
      // PGN parser already validates moves; keep the review partial if SAN conversion fails.
    }
    if (bestUci) {
      try {
        const chess = new Chess(fens[ply])
        const best = chess.move({
          from: bestUci.slice(0, 2),
          to: bestUci.slice(2, 4),
          promotion: bestUci[4] || undefined,
        })
        bestSan = best?.san
      } catch {
        // Never expose an invalid engine move as a recommendation.
      }
    }

    return {
      ply,
      color,
      san,
      fen: fens[ply],
      beforeCp: before.cp,
      afterCp: after.cp,
      lossCp: Math.round(lossCp),
      dropWinPct,
      category: classifyDrop(dropWinPct),
      playedUci,
      bestUci: bestSan ? bestUci : undefined,
      bestSan,
      bestPv: bestSan ? before.pv?.slice(0, maxPvPlies) : undefined,
      bestMate: before.mate,
      afterMate: after.mate === null ? null : -after.mate,
    }
  })
}
