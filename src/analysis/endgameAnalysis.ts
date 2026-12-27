import { Chess, type Color, type Square } from 'chess.js'

export type EndgameType =
  | 'pawn-endgame'
  | 'rook-endgame'
  | 'bishop-endgame'
  | 'knight-endgame'
  | 'queen-endgame'
  | 'minor-endgame'

export interface EndgameClassification {
  type: EndgameType
  white: Record<'p' | 'n' | 'b' | 'r' | 'q', number>
  black: Record<'p' | 'n' | 'b' | 'r' | 'q', number>
}

export interface KingActivity {
  color: 'white' | 'black'
  square: Square
  /** Manhattan distance to the nearest central square (d4/e4/d5/e5); lower is more central. */
  centerDistance: number
  /** Legal king moves when this king is to move; null for the other king. */
  legalMoves: number | null
}

export interface DirectOpposition {
  holder: 'white' | 'black'
  sideToMove: 'white' | 'black'
  whiteKing: Square
  blackKing: Square
  axis: 'file' | 'rank'
}

/** Count non-king material from a validated FEN. */
function material(position: Chess, color: Color): Record<'p' | 'n' | 'b' | 'r' | 'q', number> {
  const counts = { p: 0, n: 0, b: 0, r: 0, q: 0 }
  for (const row of position.board()) {
    for (const piece of row) {
      if (piece?.color === color && piece.type !== 'k') counts[piece.type] += 1
    }
  }
  return counts
}

/**
 * Conservative material-only classification. Mixed major/minor endings are left
 * unclassified rather than forced into a misleading bucket.
 */
export function classifyEndgame(fen: string): EndgameClassification | null {
  try {
    const position = new Chess(fen)
    const white = material(position, 'w')
    const black = material(position, 'b')
    const total = {
      p: white.p + black.p,
      n: white.n + black.n,
      b: white.b + black.b,
      r: white.r + black.r,
      q: white.q + black.q,
    }
    const hasMinor = total.n + total.b > 0
    if (total.q > 0 && total.r === 0 && !hasMinor) return { type: 'queen-endgame', white, black }
    if (total.q === 0 && total.r > 0 && !hasMinor) return { type: 'rook-endgame', white, black }
    if (total.p > 0 && total.q === 0 && total.r === 0 && total.n === 0 && total.b === 0) return { type: 'pawn-endgame', white, black }
    if (total.q === 0 && total.r === 0 && total.n === 0 && total.b > 0) return { type: 'bishop-endgame', white, black }
    if (total.q === 0 && total.r === 0 && total.b === 0 && total.n > 0) return { type: 'knight-endgame', white, black }
    if (total.q === 0 && total.r === 0 && hasMinor) return { type: 'minor-endgame', white, black }
    return null
  } catch {
    return null
  }
}

const CENTER: Square[] = ['d4', 'e4', 'd5', 'e5']

function centerDistance(square: Square): number {
  const file = square.charCodeAt(0) - 97
  const rank = Number(square[1]) - 1
  return Math.min(...CENTER.map((center) =>
    Math.abs(file - (center.charCodeAt(0) - 97)) + Math.abs(rank - (Number(center[1]) - 1)),
  ))
}

/** Descriptive king-activity snapshot; it does not label a king as objectively better. */
export function analyzeKingActivity(fen: string): KingActivity[] | null {
  try {
    const position = new Chess(fen)
    const result: KingActivity[] = []
    for (const [color, chessColor] of [['white', 'w'], ['black', 'b']] as const) {
      const king = position.board().flat().filter((piece): piece is NonNullable<typeof piece> => piece !== null).find((piece) => piece.type === 'k' && piece.color === chessColor)
      if (!king) return null
      const legalMoves = position.turn() === chessColor
        ? position.moves({ square: king.square, verbose: true }).length
        : null
      result.push({ color, square: king.square, centerDistance: centerDistance(king.square), legalMoves })
    }
    return result
  } catch {
    return null
  }
}

/**
 * Detects only immediate file/rank opposition: kings two squares apart on one
 * axis. The side not to move is recorded as holding the opposition. Diagonal and
 * distant opposition are intentionally not inferred.
 */
export function detectDirectOpposition(fen: string): DirectOpposition | null {
  try {
    const position = new Chess(fen)
    const kings = position.board().flat().filter((piece): piece is NonNullable<typeof piece> => piece !== null).filter((piece) => piece.type === 'k')
    const white = kings.find((piece) => piece.color === 'w')
    const black = kings.find((piece) => piece.color === 'b')
    if (!white || !black) return null
    const fileGap = Math.abs(white.square.charCodeAt(0) - black.square.charCodeAt(0))
    const rankGap = Math.abs(Number(white.square[1]) - Number(black.square[1]))
    const axis = fileGap === 0 && rankGap === 2 ? 'file'
      : rankGap === 0 && fileGap === 2 ? 'rank'
        : null
    if (!axis) return null
    const sideToMove = position.turn() === 'w' ? 'white' : 'black'
    return {
      holder: sideToMove === 'white' ? 'black' : 'white',
      sideToMove,
      whiteKing: white.square,
      blackKing: black.square,
      axis,
    }
  } catch {
    return null
  }
}
