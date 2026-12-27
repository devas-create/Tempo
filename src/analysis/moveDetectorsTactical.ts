import { Chess, type Square } from 'chess.js'
import { type ForkTarget, PIECE_VALUE, type PieceLike, type PinnedPiece, type VulnerablePiece, otherColor } from './moveDetectorsShared'

/** Y a-t-il un mat en un coup pour le camp au trait ? Renvoie sa notation SAN. */
export const findMateInOne = (fen: string): string | undefined => {
  try {
    const game = new Chess(fen)
    if (game.isGameOver()) return undefined
    for (const san of game.moves()) {
      if (san.includes('#')) return san
    }
    return undefined
  } catch {
    return undefined
  }
}

export const playQuiet = (fen: string, move: { from: string; to: string; promotion?: string }): Chess | null => {
  try {
    const game = new Chess(fen)
    return game.move({ from: move.from, to: move.to, promotion: move.promotion }) ? game : null
  } catch {
    return null
  }
}

/** L'attaquant le moins cher d'une liste de cases (type + case). */
export const cheapestAttacker = (game: Chess, attackers: Square[]): { attackerType?: string; attackerSquare?: Square } => {
  if (attackers.length === 0) return {}
  const cheapestSquare = attackers.reduce((best, square) => {
    const value = PIECE_VALUE[game.get(square)?.type ?? 'p'] ?? 0
    const bestValue = PIECE_VALUE[game.get(best)?.type ?? 'p'] ?? 99
    return value < bestValue ? square : best
  }, attackers[0])
  return { attackerType: game.get(cheapestSquare)?.type, attackerSquare: cheapestSquare }
}

/** Pièces du camp qui vient de jouer, attaquées sans défense suffisante après le coup. */
export const vulnerableAfter = (fen: string, played: PieceLike): VulnerablePiece[] => {
  try {
    const after = playQuiet(fen, played)
    if (!after) return []
    const mineColor = played.color
    const theirColor = otherColor(mineColor)
    const found: VulnerablePiece[] = []
    for (const row of after.board()) {
      for (const cell of row) {
        if (!cell || cell.color !== mineColor || cell.type === 'k') continue
        const attackers = after.attackers(cell.square, theirColor)
        if (attackers.length === 0) continue
        const defenders = after.attackers(cell.square, mineColor)
        if (defenders.length === 0) {
          found.push({ type: cell.type, square: cell.square, ...cheapestAttacker(after, attackers) })
          continue
        }
        const cheapest = attackers.reduce((min, square) => {
          const value = PIECE_VALUE[after.get(square)?.type ?? 'p'] ?? 0
          return value < min ? value : min
        }, 99)
        if (cheapest < PIECE_VALUE[cell.type]) {
          found.push({ type: cell.type, square: cell.square, ...cheapestAttacker(after, attackers) })
        } else if (attackers.length > defenders.length && PIECE_VALUE[cell.type] >= 3) {
          // Attaquée plus de fois qu'elle n'est défendue : l'échange de matériel est perdant.
          found.push({ type: cell.type, square: cell.square, ...cheapestAttacker(after, attackers), overworked: true })
        }
      }
    }
    return found
  } catch {
    return []
  }
}

/** La pièce déplacée par `move` attaque-t-elle au moins deux pièces adverses valables ? */
export const findForkTargets = (
  fen: string,
  move: { from: string; to: string; promotion?: string; piece: string; color: 'w' | 'b' },
): ForkTarget[] | null => {
  try {
    const after = playQuiet(fen, move)
    if (!after) return null
    const mineColor = move.color
    const targets: ForkTarget[] = []
    for (const row of after.board()) {
      for (const cell of row) {
        if (!cell || cell.color === mineColor) continue
        if (after.attackers(cell.square, mineColor as 'w' | 'b').includes(move.to as Square)) {
          targets.push({ type: cell.type, square: cell.square })
        }
      }
    }
    if (targets.length < 2) return null
    const king = targets.find((target) => target.type === 'k')
    const others = targets
      .filter((target) => target.type !== 'k')
      .filter(
        (target) =>
          PIECE_VALUE[target.type] >= PIECE_VALUE[move.piece] ||
          after.attackers(target.square, otherColor(mineColor as 'w' | 'b')).length === 0,
      )
      .sort((a, b) => PIECE_VALUE[b.type] - PIECE_VALUE[a.type])
    const valid = king && others.length >= 1 ? [king, others[0]] : others.length >= 2 ? others.slice(0, 2) : null
    return valid
  } catch {
    return null
  }
}

/** Pièces de `color` clouées à leur roi par une pièce adverse (géométrie). */
export const pinnedAgainstMe = (fen: string, color: 'w' | 'b'): PinnedPiece[] => {
  try {
    const game = new Chess(fen)
    const board = game.board()
    const found: PinnedPiece[] = []
    const coords: { row: number; file: number }[] = []
    for (let row = 0; row < 8; row++) {
      for (let file = 0; file < 8; file++) {
        const cell = board[row][file]
        if (cell && cell.color === color && cell.type === 'k') coords.push({ row, file })
      }
    }
    const king = coords[0]
    if (!king) return []
    const directions = [
      [-1, -1], [-1, 0], [-1, 1],
      [0, -1], [0, 1],
      [1, -1], [1, 0], [1, 1],
    ] as const
    for (const [dr, df] of directions) {
      let row = king.row + dr
      let file = king.file + df
      let first: { row: number; file: number; type: string } | null = null
      while (row >= 0 && row < 8 && file >= 0 && file < 8) {
        const cell = board[row][file]
        if (cell) {
          if (!first) {
            if (cell.color !== color || cell.type === 'k') break
            first = { row, file, type: cell.type }
          } else {
            const slider = board[row][file]
            if (slider && slider.color !== color) {
              const diagonal = dr !== 0 && df !== 0
              const usable = slider.type === 'q' || (diagonal ? slider.type === 'b' : slider.type === 'r')
              if (usable) {
                found.push({
                  type: first.type,
                  square: board[first.row][first.file]!.square,
                  byType: slider.type,
                  bySquare: slider.square,
                })
              }
            }
            break
          }
        }
        row += dr
        file += df
      }
    }
    return found
  } catch {
    return []
  }
}

/** Le segment a→b passe-t-il par `through` (aligné et strictement entre les deux) ? */
export const betweenOnLine = (a: string, b: string, through: string): boolean => {
  const ax = a.charCodeAt(0)
  const ay = a.charCodeAt(1)
  const bx = b.charCodeAt(0)
  const by = b.charCodeAt(1)
  const tx = through.charCodeAt(0)
  const ty = through.charCodeAt(1)
  if ((bx - ax) * (ty - ay) - (by - ay) * (tx - ax) !== 0) return false
  const dot = (bx - ax) * (tx - ax) + (by - ay) * (ty - ay)
  const length = (bx - ax) ** 2 + (by - ay) ** 2
  return dot > 0 && dot < length
}

/** Le pion en `square` (couleur `color`) est-il passé ? */
export const isPassedPawn = (fen: string, square: string, color: 'w' | 'b'): boolean => {
  try {
    const game = new Chess(fen)
    const board = game.board()
    const file = square.charCodeAt(0) - 97
    const rank = Number(square[1]) - 1
    for (let df = -1; df <= 1; df++) {
      const f = file + df
      if (f < 0 || f > 7) continue
      const ranks = color === 'w'
        ? Array.from({ length: 7 - rank }, (_, index) => rank + 1 + index)
        : Array.from({ length: rank }, (_, index) => rank - 1 - index)
      for (const r of ranks) {
        const cell = board[7 - r][f]
        if (cell && cell.color !== color && cell.type === 'p') return false
      }
    }
    return true
  } catch {
    return false
  }
}

/** Le roi de `color` est-il bloqué sur sa dernière rangée avec une grosse pièce adverse ? */
export const backRankWeak = (fen: string, color: 'w' | 'b'): boolean => {
  try {
    const game = new Chess(fen)
    const board = game.board()
    const homeRank = color === 'w' ? 7 : 0
    let king: { row: number; file: number } | null = null
    for (let row = 0; row < 8; row++) {
      for (let file = 0; file < 8; file++) {
        const cell = board[row][file]
        if (cell && cell.color === color && cell.type === 'k') king = { row, file }
      }
    }
    if (!king || king.row !== homeRank) return false
    for (const df of [-1, 0, 1]) {
      const f = king.file + df
      if (f < 0 || f > 7) continue
      const inFront = board[homeRank + (color === 'w' ? -1 : 1)]?.[f]
      if (df !== 0) {
        const beside = board[homeRank][f]
        if (!beside || beside.color !== color) return false
      }
      if (inFront && inFront.color !== color) return false
    }
    return board.flat().some((cell) => cell && cell.color !== color && (cell.type === 'r' || cell.type === 'q'))
  } catch {
    return false
  }
}

/** L'adversaire a-t-il une fourchette imminente après le coup joué ? */
export const opponentForkThreat = (fen: string): { san: string; targets: ForkTarget[] } | null => {
  try {
    const game = new Chess(fen)
    const candidates = game
      .moves({ verbose: true })
      .filter(
        (move) =>
          move.piece === 'n' ||
          move.san.includes('+') ||
          move.san.includes('x'),
      )
      .slice(0, 14)
    for (const move of candidates) {
      const targets = findForkTargets(fen, { from: move.from, to: move.to, promotion: move.promotion, piece: move.piece, color: move.color })
      if (targets) return { san: move.san, targets }
    }
    return null
  } catch {
    return null
  }
}
