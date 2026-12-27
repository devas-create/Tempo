import { Chess, type Square } from 'chess.js'
import { classifyEndgame } from './endgameAnalysis'

export type BishopSquareColor = 'light' | 'dark'

export interface BishopSideProfile {
  count: number
  lightSquares: number
  darkSquares: number
  hasBishopPair: boolean
}

export interface BishopEndgameProfile {
  white: BishopSideProfile
  black: BishopSideProfile
  /** Defined only when each side has exactly one bishop. */
  singleBishopsOnOppositeColors: boolean | null
  /** Defined only when each side has exactly one bishop. */
  singleBishopsOnSameColor: boolean | null
}

/** Board-square color: a1 is dark. */
function squareColor(square: Square): BishopSquareColor {
  const file = square.charCodeAt(0) - 97
  const rank = Number(square[1]) - 1
  return (file + rank) % 2 === 0 ? 'dark' : 'light'
}

/**
 * Describes bishop color complexes in material-only bishop endgames.
 * It does not infer good/bad bishops, fortress chances, or drawishness.
 */
export function analyzeBishopEndgame(fen: string): BishopEndgameProfile | null {
  try {
    if (classifyEndgame(fen)?.type !== 'bishop-endgame') return null
    const position = new Chess(fen)
    const result = {
      white: { count: 0, lightSquares: 0, darkSquares: 0, hasBishopPair: false },
      black: { count: 0, lightSquares: 0, darkSquares: 0, hasBishopPair: false },
    }
    for (const piece of position.board().flat()) {
      if (!piece || piece.type !== 'b') continue
      const side = piece.color === 'w' ? result.white : result.black
      side.count += 1
      if (squareColor(piece.square) === 'light') side.lightSquares += 1
      else side.darkSquares += 1
    }
    result.white.hasBishopPair = result.white.lightSquares > 0 && result.white.darkSquares > 0
    result.black.hasBishopPair = result.black.lightSquares > 0 && result.black.darkSquares > 0
    const exactlyOneEach = result.white.count === 1 && result.black.count === 1
    const whiteColor = result.white.lightSquares === 1 ? 'light' : result.white.darkSquares === 1 ? 'dark' : null
    const blackColor = result.black.lightSquares === 1 ? 'light' : result.black.darkSquares === 1 ? 'dark' : null
    return {
      ...result,
      singleBishopsOnOppositeColors: exactlyOneEach && whiteColor && blackColor
        ? whiteColor !== blackColor
        : null,
      singleBishopsOnSameColor: exactlyOneEach && whiteColor && blackColor
        ? whiteColor === blackColor
        : null,
    }
  } catch {
    return null
  }
}
