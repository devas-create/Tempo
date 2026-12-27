import { Chess, type Color, type Square } from 'chess.js'
import { classifyEndgame } from './endgameAnalysis'

export type RookFileStatus = 'open' | 'semi-open' | 'closed'

export interface RookPlacementEvidence {
  square: Square
  fileStatus: RookFileStatus
  onSeventhRank: boolean
  behindPassedPawn: boolean
}

export interface RookSideEvidence {
  rookCount: number
  rooks: RookPlacementEvidence[]
  passedPawns: Square[]
}

export interface RookEndgameProfile {
  white: RookSideEvidence
  black: RookSideEvidence
}

/**
 * Describes verifiable rook/pawn geometry in pure rook endgames.
 * It does not evaluate whether a rook placement is strategically good,
 * whether a position is won/drawn, or whether a theoretical technique applies.
 */
export function analyzeRookEndgame(fen: string): RookEndgameProfile | null {
  try {
    if (classifyEndgame(fen)?.type !== 'rook-endgame') return null
    const position = new Chess(fen)
    const board = position.board().flat().filter((piece): piece is NonNullable<typeof piece> => piece !== null)
    const pawns = board.filter((piece) => piece.type === 'p')
    const rooks = board.filter((piece) => piece.type === 'r')
    const files = 'abcdefgh'

    const isPassed = (color: Color, square: Square) => {
      const file = square.charCodeAt(0) - 97
      const rank = Number(square[1])
      return !pawns.some((enemy) => {
        if (enemy.color === color) return false
        const enemyFile = enemy.square.charCodeAt(0) - 97
        const enemyRank = Number(enemy.square[1])
        return Math.abs(enemyFile - file) <= 1
          && (color === 'w' ? enemyRank > rank : enemyRank < rank)
      })
    }

    const sideEvidence = (color: Color): RookSideEvidence => {
      const ownPawns = pawns.filter((pawn) => pawn.color === color)
      const enemyPawns = pawns.filter((pawn) => pawn.color !== color)
      const passedPawns = ownPawns.filter((pawn) => isPassed(color, pawn.square))
      const sideRooks = rooks.filter((rook) => rook.color === color)
      return {
        rookCount: sideRooks.length,
        passedPawns: passedPawns.map((pawn) => pawn.square).sort(),
        rooks: sideRooks.map((rook) => {
          const file = rook.square[0]
          const ownOnFile = ownPawns.some((pawn) => pawn.square[0] === file)
          const enemyOnFile = enemyPawns.some((pawn) => pawn.square[0] === file)
          const fileStatus: RookFileStatus = !ownOnFile && !enemyOnFile
            ? 'open'
            : !ownOnFile ? 'semi-open' : 'closed'
          const rookRank = Number(rook.square[1])
          const onSeventhRank = color === 'w' ? rookRank === 7 : rookRank === 2
          const behindPassedPawn = passedPawns.some((pawn) =>
            pawn.square[0] === file
            && (color === 'w'
              ? rookRank < Number(pawn.square[1])
              : rookRank > Number(pawn.square[1])),
          )
          return { square: rook.square, fileStatus, onSeventhRank, behindPassedPawn }
        }).sort((a, b) => files.indexOf(a.square[0]) - files.indexOf(b.square[0]) || a.square.localeCompare(b.square)),
      }
    }

    return { white: sideEvidence('w'), black: sideEvidence('b') }
  } catch {
    return null
  }
}
