import type { Chess } from 'chess.js'
import { playUci } from './tacticalPatterns'

export type PinType = 'absolute' | 'relative'

export interface PinCandidate {
  moveUci: string
  pinner: string
  pinned: string
  target: string
  pinType: PinType
}

/**
 * Repère les clouages géométriques créés après un coup légal.
 *
 * Un clouage absolu place le roi derrière la pièce attaquée ; un clouage
 * relatif place derrière elle une pièce de valeur supérieure. Le motif est
 * géométrique : ce détecteur ne vérifie pas si le clouage est réellement
 * exploitable après les réponses adverses, ni si le pinner est lui-même cloué.
 */
export function detectPinsAfterMove(fen: string, uci?: string): PinCandidate[] {
  if (!uci || uci.length < 4) return []

  try {
    const played = playUci(fen, uci)
    if (!played) return []
    const chess = played.after
    const moved = played.moved

    const board = chess.board()
    const result: PinCandidate[] = []
    const directions = [
      [-1, -1], [-1, 0], [-1, 1],
      [0, -1],           [0, 1],
      [1, -1],  [1, 0],  [1, 1],
    ] as const

    for (let row = 0; row < 8; row++) {
      for (let file = 0; file < 8; file++) {
        const pinner = board[row][file]
        if (!pinner || pinner.color !== moved.color) continue
        if (pinner.type !== 'b' && pinner.type !== 'r' && pinner.type !== 'q') continue

        for (const [dr, df] of directions) {
          const diagonal = dr !== 0 && df !== 0
          if (pinner.type === 'b' && !diagonal) continue
          if (pinner.type === 'r' && diagonal) continue

          const first = findNextPiece(board, row, file, dr, df)
          if (!first) continue
          const pinnedPiece = board[first.row][first.file]
          if (!pinnedPiece || pinnedPiece.color === pinner.color) continue
          if (pinnedPiece.type === 'k') continue // un roi attaqué en premier = échec ou enfilade, pas un clouage

          const second = findNextPiece(board, first.row, first.file, dr, df)
          if (!second) continue
          const targetPiece = board[second.row][second.file]
          if (!targetPiece || targetPiece.color !== pinnedPiece.color) continue

          const pinType: PinType | null = targetPiece.type === 'k'
            ? 'absolute'
            : pieceValue(targetPiece.type) > pieceValue(pinnedPiece.type)
              ? 'relative'
              : null
          if (!pinType) continue

          result.push({
            moveUci: moved.from + moved.to + (moved.promotion ?? ''),
            pinner: squareAt(row, file),
            pinned: squareAt(first.row, first.file),
            target: squareAt(second.row, second.file),
            pinType,
          })
        }
      }
    }

    return result
  } catch {
    return []
  }
}

function findNextPiece(
  board: ReturnType<Chess['board']>,
  row: number,
  file: number,
  dr: number,
  df: number,
): { row: number; file: number } | null {
  let nextRow = row + dr
  let nextFile = file + df
  while (nextRow >= 0 && nextRow < 8 && nextFile >= 0 && nextFile < 8) {
    if (board[nextRow][nextFile]) return { row: nextRow, file: nextFile }
    nextRow += dr
    nextFile += df
  }
  return null
}

function squareAt(row: number, file: number): string {
  return String.fromCharCode(97 + file) + String(8 - row)
}

function pieceValue(type: string): number {
  switch (type) {
    case 'q': return 9
    case 'r': return 5
    case 'b':
    case 'n': return 3
    case 'p': return 1
    default: return 0
  }
}
