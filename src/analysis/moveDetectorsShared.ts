import { Chess, type Square } from 'chess.js'

export type PieceLike = {
  san: string
  from: string
  to: string
  promotion?: string
  piece: string
  color: 'w' | 'b'
  captured?: string
}

export interface VulnerablePiece {
  type: string
  square: Square
  attackerType?: string
  attackerSquare?: Square
  overworked?: boolean // attaquée plus de fois qu'elle n'est défendue
}

export interface ForkTarget {
  type: string
  square: Square
}

export interface PinnedPiece {
  type: string
  square: Square
  byType: string
  bySquare: Square
}

export const PIECE_VALUE: Record<string, number> = { q: 9, r: 5, b: 3, n: 3, p: 1, k: 0 }


export const otherColor = (color: 'w' | 'b') => (color === 'w' ? 'b' : 'w')

export const parseMove = (fen: string, notation: string, uci = false): PieceLike | undefined => {
  try {
    const game = new Chess(fen)
    const move = uci
      ? game.move({ from: notation.slice(0, 2), to: notation.slice(2, 4), promotion: notation[4] || undefined })
      : game.move(notation)
    return (move as PieceLike) ?? undefined
  } catch {
    return undefined
  }
}
