import { Chess, type Square } from 'chess.js'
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
    return pinsBy(played.after, played.moved.color, played.moved.from + played.moved.to + (played.moved.promotion ?? ''))
  } catch {
    return []
  }
}

/**
 * Le coup profite d'un clouage déjà en place : il prend la pièce clouée, ou l'attaque avec la pièce
 * jouée alors que le clouage tient toujours. Géométrique, comme la détection de création.
 */
export function exploitsPin(fen: string, uci?: string): boolean {
  if (!uci || uci.length < 4) return false
  try {
    const played = playUci(fen, uci)
    if (!played) return false
    const { before, after, moved } = played
    const to = moved.to as Square
    return pinsBy(before, moved.color, '').some((pin) => {
      // La pièce qui cloue ne « profite » pas de son propre clouage en se déplaçant.
      if (pin.pinner === moved.from) return false
      if (to === pin.pinned) return true
      return pinsBy(after, moved.color, '').some((kept) => kept.pinned === pin.pinned)
        && after.attackers(pin.pinned as Square, moved.color).includes(to)
    })
  } catch {
    return false
  }
}

/**
 * Un mat qui ne tient que parce qu'une pièce adverse est clouée exploite ce clouage :
 * la pièce clouée ne peut ni prendre le donneur de mat, ni s'interposer. Test causal
 * sans moteur : si la pièce clouée, libre de ses mouvements géométriques, pouvait
 * annuler le mat, le clouage fait partie de la preuve du mat. Une fuite qui laisse le
 * roi en échec à travers la case libérée ne compte pas : c'est le clouage lui-même.
 */
export function mateReliesOnPin(fen: string, uci?: string): boolean {
  if (!uci || uci.length < 4) return false
  try {
    const played = playUci(fen, uci)
    if (!played || !played.after.isCheckmate()) return false
    for (const pin of pinsBy(played.before, played.color, '')) {
      if (pin.pinType !== 'absolute') continue
      if (pin.pinner === played.moved.from) continue
      const piece = played.after.get(pin.pinned as Square)
      if (!piece || piece.color === played.color) continue
      for (const target of pieceTargets(played.after, pin.pinned as Square, piece)) {
        const escaped = new Chess(played.after.fen())
        escaped.remove(pin.pinned as Square)
        escaped.put({ type: piece.type, color: piece.color }, target as Square)
        const king = escaped.board().flat().find((p) => p?.type === 'k' && p.color !== played.color)
        if (!king) continue
        const realChecks = escaped.attackers(king.square as Square, played.color)
          .filter((from) => !passesThrough(escaped, from, king.square as Square, pin.pinned as Square))
        if (realChecks.length === 0) return true
      }
    }
    return false
  } catch {
    return false
  }
}

/**
 * Un échec dont la case d'arrivée est attaquée par une pièce adverse clouée exploite
 * ce clouage : sans le clouage, la pièce prendrait le donneur d'échec. Seules les
 * pièces clouées contre leur roi comptent : un clouage relatif autorise la prise.
 */
export function checkUsesPin(fen: string, uci?: string): boolean {
  if (!uci || uci.length < 4) return false
  try {
    const played = playUci(fen, uci)
    if (!played || !played.after.isCheck() || played.after.isCheckmate()) return false
    for (const pin of pinsBy(played.before, played.color, '')) {
      if (pin.pinType !== 'absolute') continue
      if (pin.pinner === played.moved.from) continue
      const piece = played.after.get(pin.pinned as Square)
      if (!piece || piece.color === played.color) continue
      if (played.after.attackers(played.to as Square, piece.color).includes(pin.pinned as Square)) return true
    }
    return false
  } catch {
    return false
  }
}

/** Une pièce coulante attaque-t-elle `to` en passant par `middle` ? */
function passesThrough(chess: Chess, from: Square, to: Square, middle: Square): boolean {
  const piece = chess.get(from)
  if (!piece || (piece.type !== 'b' && piece.type !== 'r' && piece.type !== 'q')) return false
  const df = from.charCodeAt(0) - to.charCodeAt(0)
  const dr = Number(from[1]) - Number(to[1])
  const mf = from.charCodeAt(0) - middle.charCodeAt(0)
  const mr = Number(from[1]) - Number(middle[1])
  if (df !== 0 && dr !== 0 && Math.abs(df) !== Math.abs(dr)) return false
  if (df !== 0 && mf !== 0 && Math.sign(mf) !== Math.sign(df)) return false
  if (dr !== 0 && mr !== 0 && Math.sign(mr) !== Math.sign(dr)) return false
  return Math.abs(mf) < Math.abs(df) || Math.abs(mr) < Math.abs(dr)
}

/** Cases que la pièce pourrait atteindre en ignorant les clouages (occupations respectées). */
function pieceTargets(chess: Chess, from: Square, piece: { type: string; color: 'w' | 'b' }): Square[] {
  const targets: Square[] = []
  const file = from.charCodeAt(0)
  const rank = Number(from[1])
  const occupiedBy = (f: number, r: number) => {
    if (f < 97 || f > 104 || r < 1 || r > 8) return 'edge'
    const at = chess.get((String.fromCharCode(f) + r) as Square)
    if (!at) return null
    return at.color === piece.color ? 'own' : 'enemy'
  }
  const push = (f: number, r: number) => {
    const state = occupiedBy(f, r)
    if (state === 'edge' || state === 'own') return false
    targets.push((String.fromCharCode(f) + r) as Square)
    return state === null
  }
  const step = (f: number, r: number) => push(f, r)
  switch (piece.type) {
    case 'n':
      for (const [df, dr] of [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]]) {
        step(file + df, rank + dr)
      }
      break
    case 'b':
      for (const [df, dr] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        for (let f = file + df, r = rank + dr; push(f, r); f += df, r += dr);
      }
      break
    case 'r':
      for (const [df, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        for (let f = file + df, r = rank + dr; push(f, r); f += df, r += dr);
      }
      break
    case 'q':
      for (const [df, dr] of [[1, 1], [1, -1], [-1, 1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
        for (let f = file + df, r = rank + dr; push(f, r); f += df, r += dr);
      }
      break
    case 'p': {
      const dir = piece.color === 'w' ? 1 : -1
      if (occupiedBy(file, rank + dir) === null) step(file, rank + dir)
      if ((piece.color === 'w' && rank === 2) || (piece.color === 'b' && rank === 7)) {
        if (occupiedBy(file, rank + dir) === null && occupiedBy(file, rank + 2 * dir) === null) {
          step(file, rank + 2 * dir)
        }
      }
      for (const df of [-1, 1]) {
        const state = occupiedBy(file + df, rank + dir)
        if (state === 'enemy') step(file + df, rank + dir)
      }
      break
    }
    default: break
  }
  return targets
}

/** Le coup prend une pièce clouée par un clouage déjà en place (pas celui qu'il crée). */
export function capturesPinnedPiece(fen: string, uci?: string): boolean {
  if (!uci || uci.length < 4) return false
  try {
    const played = playUci(fen, uci)
    if (!played || !played.moved.captured) return false
    return pinsBy(played.before, played.color, '').some(
      (pin) => pin.pinner !== played.from && played.to === pin.pinned,
    )
  } catch {
    return false
  }
}

/** Clouages exercés par le camp donné dans la position. */
function pinsBy(chess: Chess, color: 'w' | 'b', moveUci: string): PinCandidate[] {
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
        if (!pinner || pinner.color !== color) continue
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
            moveUci,
            pinner: squareAt(row, file),
            pinned: squareAt(first.row, first.file),
            target: squareAt(second.row, second.file),
            pinType,
          })
        }
      }
    }

    return result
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
