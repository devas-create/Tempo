import { Chess, type Square } from 'chess.js'

export const PROMOTION_PIECES = ['q', 'r', 'b', 'n'] as const
export type PromotionPiece = typeof PROMOTION_PIECES[number]

/** True only when the requested destination is a legal promotion move in this position. */
export function isPromotionMove(fen: string, from: string, to: string): boolean {
  try {
    const game = new Chess(fen)
    const piece = game.get(from as Square)
    if (!piece || piece.type !== 'p') return false
    const lastRank = piece.color === 'w' ? '8' : '1'
    if (to[1] !== lastRank) return false
    return game.moves({ square: from as Square, verbose: true })
      .some((move) => move.to === to && !!move.promotion)
  } catch {
    return false
  }
}
