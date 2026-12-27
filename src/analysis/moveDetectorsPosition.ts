import { Chess, type Square } from 'chess.js'
import { PIECE_VALUE, type PieceLike, otherColor } from './moveDetectorsShared'
import { isPassedPawn } from './moveDetectorsTactical'

// ── Contexte de position : des messages utiles quel que soit le coup joué.

/** Écart de matériel en pions (positif = le camp `color` mène). */
export const materialBalancePawns = (fen: string, color: 'w' | 'b'): number => {
  try {
    const game = new Chess(fen)
    let diff = 0
    for (const row of game.board()) {
      for (const cell of row) {
        if (!cell || cell.type === 'k') continue
        diff += cell.color === color ? PIECE_VALUE[cell.type] : -PIECE_VALUE[cell.type]
      }
    }
    return diff
  } catch {
    return 0
  }
}

/** Pièces mineures développées (hors cases d'origine) de chaque camp. */
export const developmentCounts = (fen: string): { white: number; black: number } => {
  try {
    const game = new Chess(fen)
    const home: Record<'w' | 'b', Set<string>> = {
      w: new Set(['b1', 'g1', 'c1', 'f1']),
      b: new Set(['b8', 'g8', 'c8', 'f8']),
    }
    const counts = { white: 0, black: 0 }
    for (const row of game.board()) {
      for (const cell of row) {
        if (!cell || (cell.type !== 'n' && cell.type !== 'b')) continue
        if (!home[cell.color].has(cell.square)) counts[cell.color === 'w' ? 'white' : 'black'] += 1
      }
    }
    return counts
  } catch {
    return { white: 0, black: 0 }
  }
}

/** Le roi de `color` est-il encore sur sa case de départ (centre) ? */
export const kingIsCentered = (fen: string, color: 'w' | 'b'): boolean => {
  try {
    const game = new Chess(fen)
    const home = color === 'w' ? 'e1' : 'e8'
    for (const row of game.board()) {
      for (const cell of row) {
        if (cell && cell.color === color && cell.type === 'k') return cell.square === home
      }
    }
    return false
  } catch {
    return false
  }
}

/** Les dames sont-elles hors du plateau (indicateur de finale) ? */
export const isEndgame = (fen: string): boolean => {
  try {
    const game = new Chess(fen)
    return !game.board().flat().some((cell) => cell && cell.type === 'q')
  } catch {
    return false
  }
}

/** Pions passés de chaque camp (cases). */
export const passedPawns = (fen: string): { white: string[]; black: string[] } => {
  try {
    const game = new Chess(fen)
    const result = { white: [] as string[], black: [] as string[] }
    for (const row of game.board()) {
      for (const cell of row) {
        if (!cell || cell.type !== 'p') continue
        if (isPassedPawn(fen, cell.square, cell.color)) result[cell.color === 'w' ? 'white' : 'black'].push(cell.square)
      }
    }
    return result
  } catch {
    return { white: [], black: [] }
  }
}

/** Le camp `color` a-t-il la paire de fous ? */
export const hasBishopPair = (fen: string, color: 'w' | 'b'): boolean => {
  try {
    const game = new Chess(fen)
    return game.board().flat().filter((cell) => cell && cell.color === color && cell.type === 'b').length >= 2
  } catch {
    return false
  }
}

/** Pièce de `color` défendant au moins deux pièces attaquées : surchargée. */
export const findOverloaded = (fen: string, color: 'w' | 'b'): { square: Square; type: string; targets: { type: string; square: Square }[] } | null => {
  try {
    const game = new Chess(fen)
    const theirColor = otherColor(color)
    for (const row of game.board()) {
      for (const cell of row) {
        if (!cell || cell.color !== color || cell.type === 'k' || cell.type === 'p') continue
        const targets: { type: string; square: Square }[] = []
        for (const other of game.board().flat()) {
          if (!other || other.color !== color || other.square === cell.square || other.type === 'k') continue
          const attacked = game.attackers(other.square, theirColor).length > 0
          const defendedByCell = game.attackers(other.square, color).includes(cell.square)
          if (attacked && defendedByCell) targets.push({ type: other.type, square: other.square })
        }
        if (targets.length >= 2) return { square: cell.square, type: cell.type, targets: targets.slice(0, 2) }
      }
    }
    return null
  } catch {
    return null
  }
}

/** Première trouée : case vide de notre camp qu'aucun pion ne pourra défendre et que l'adversaire contrôle. */
export const findHole = (fen: string, color: 'w' | 'b'): Square | null => {
  try {
    const game = new Chess(fen)
    const board = game.board()
    const theirColor = otherColor(color)
    const rows = color === 'w' ? [4, 3] : [3, 4]
    for (const row of rows) {
      for (let file = 2; file <= 5; file++) {
        const cell = board[row][file]
        if (cell) continue
        const square = ('abcdefgh'[file] + String(8 - row)) as Square
        if (board.flat().some((pawn) => pawn && pawn.color === color && pawn.type === 'p' && Math.abs(pawn.square.charCodeAt(0) - 97 - file) <= 1)) continue
        if (game.attackers(square, theirColor).length === 0) continue
        return square
      }
    }
    return null
  } catch {
    return null
  }
}

/** Le coup d'une prise ouvre-t-il entièrement la colonne d'arrivée ? */
export const openFileAfterCapture = (fen: string, played: PieceLike): string | null => {
  try {
    const game = new Chess(fen)
    const move = game.move({ from: played.from, to: played.to, promotion: played.promotion })
    if (!move || !move.captured) return null
    const file = played.to.charCodeAt(0) - 97
    const anyPawn = game.board().flat().some((cell) => cell && cell.type === 'p' && cell.square.charCodeAt(0) - 97 === file)
    return anyPawn ? null : played.to[0]
  } catch {
    return null
  }
}

/** Un pion avancé a-t-il fissuré l'abri du roi roqué ? */
export const shieldCracked = (fen: string, played: PieceLike): boolean => {
  try {
    const game = new Chess(fen)
    const kingHome: Record<'w' | 'b', { king: string; shield: string[] }> = {
      w: { king: 'g1', shield: ['f2', 'g2', 'h2'] },
      b: { king: 'g8', shield: ['f7', 'g7', 'h7'] },
    }
    const home = kingHome[played.color]
    const king = game.board().flat().find((cell) => cell && cell.color === played.color && cell.type === 'k')
    if (!king || king.square !== home.king) return false
    return played.piece === 'p' && home.shield.includes(played.from)
  } catch {
    return false
  }
}

/** Écart de mobilité : renvoie (mes coups, leurs coups) si calculable. */
export const mobilityGap = (fen: string): { mine: number; theirs: number } | null => {
  try {
    const game = new Chess(fen)
    const parts = fen.split(' ')
    const theirs = game.moves().length
    if (parts[1] !== 'w' && parts[1] !== 'b') return null
    const swapped = [parts[0], parts[1] === 'w' ? 'b' : 'w', ...parts.slice(2)].join(' ')
    const mine = new Chess(swapped).moves().length
    return { mine, theirs }
  } catch {
    return null
  }
}

/** Pions doublés ou isolés : renvoie le défaut et les cases. */
export const pawnStructureFlaws = (fen: string, color: 'w' | 'b'): { kind: 'doubled' | 'isolated'; squares: string[] } | null => {
  try {
    const game = new Chess(fen)
    const byFile: Record<number, string[]> = {}
    for (const cell of game.board().flat()) {
      if (!cell || cell.color !== color || cell.type !== 'p') continue
      const file = cell.square.charCodeAt(0) - 97
      byFile[file] = [...(byFile[file] ?? []), cell.square]
    }
    const entries = Object.entries(byFile)
    for (const [, squares] of entries) {
      if (squares.length >= 2) return { kind: 'doubled', squares }
    }
    for (const [file, squares] of entries) {
      const f = Number(file)
      if (!(f - 1 in byFile) && !(f + 1 in byFile)) return { kind: 'isolated', squares }
    }
    return null
  } catch {
    return null
  }
}

/** Cavalier au bord (fichier a/h) : mal placé. */
export const knightOnRim = (fen: string, color: 'w' | 'b'): string | null => {
  try {
    const game = new Chess(fen)
    const knight = game.board().flat().find((cell) => cell && cell.color === color && cell.type === 'n' && (cell.square[0] === 'a' || cell.square[0] === 'h'))
    return knight?.square ?? null
  } catch {
    return null
  }
}

/** Dame adverse sans défenseur : une cible à chercher. */
export const enemyQueenUndefended = (fen: string, myColor: 'w' | 'b'): string | null => {
  try {
    const game = new Chess(fen)
    const theirColor = otherColor(myColor)
    const queen = game.board().flat().find((cell) => cell && cell.color === theirColor && cell.type === 'q')
    if (!queen) return null
    return game.attackers(queen.square, theirColor).length === 0 ? queen.square : null
  } catch {
    return null
  }
}

/** La tour s'installe sur la 7e rangée adverse (2e pour les noirs) face aux pions. */
export const rookToSeventh = (played: PieceLike | undefined): boolean =>
  !!played && played.piece === 'r' && ((played.color === 'w' && played.to[1] === '7') || (played.color === 'b' && played.to[1] === '2'))

/** Cavalier en avant-poste : en terres ennemies, protégé par un pion, inattaquable par les pions adverses. */
export const knightOnOutpost = (afterFen: string, square: Square, color: 'w' | 'b'): boolean => {
  try {
    const game = new Chess(afterFen)
    const cell = game.get(square)
    if (!cell || cell.type !== 'n' || cell.color !== color) return false
    const rank = Number(square[1])
    const file = square.charCodeAt(0) - 97
    if (color === 'w' ? rank < 4 : rank > 5) return false
    const defended = game.attackers(square, color).some((sq) => game.get(sq)?.type === 'p')
    if (!defended) return false
    for (const pawn of game.board().flat()) {
      if (!pawn || pawn.color === color || pawn.type !== 'p') continue
      const pawnFile = pawn.square.charCodeAt(0) - 97
      const pawnRank = Number(pawn.square[1])
      if (Math.abs(pawnFile - file) === 1 && (color === 'w' ? pawnRank > rank : pawnRank < rank)) return false
    }
    return true
  } catch {
    return false
  }
}

/** Prise qui gagne l'échange : une pièce mineure capture une tour. */
export const winsExchange = (played: PieceLike | undefined): boolean =>
  !!played && played.captured === 'r' && (played.piece === 'n' || played.piece === 'b')

/** Tour encore sur sa case d'origine, enfermée derrière ses propres pions. */
export const passiveRook = (fen: string, color: 'w' | 'b'): Square | null => {
  try {
    const game = new Chess(fen)
    const homes = color === 'w' ? ['a1', 'h1'] : ['a8', 'h8']
    const rook = game.board().flat().find((cell) => cell && cell.color === color && cell.type === 'r' && homes.includes(cell.square))
    if (!rook) return null
    const file = rook.square.charCodeAt(0) - 97
    const othersOnFile = game.board().flat().some((cell) => cell && cell.square !== rook.square && cell.square.charCodeAt(0) - 97 === file)
    return othersOnFile ? rook.square : null
  } catch {
    return null
  }
}

/** Fou encore à la maison, enfermé par ses pions sur ses deux diagonales. */
export const bishopHomeBlocked = (fen: string, color: 'w' | 'b'): Square | null => {
  try {
    const game = new Chess(fen)
    const homes = color === 'w' ? ['c1', 'f1'] : ['c8', 'f8']
    const bishop = game.board().flat().find((cell) => cell && cell.color === color && cell.type === 'b' && homes.includes(cell.square))
    if (!bishop) return null
    const dir = color === 'w' ? 1 : -1
    const homeRank = color === 'w' ? 1 : 8
    const file = bishop.square.charCodeAt(0) - 97
    const blocked = ([file - 1, file + 1] as number[]).filter((f) => {
      if (f < 0 || f > 7) return false
      const cell = game.get(('abcdefgh'[f] + String(homeRank + dir)) as Square)
      return !!cell && cell.color === color && cell.type === 'p'
    }).length
    return blocked >= 2 ? bishop.square : null
  } catch {
    return null
  }
}

/** Batterie : deux tours de `color` doublées sur la même colonne, sans pièce entre elles. */
export const rookBattery = (afterFen: string, played: PieceLike): boolean => {
  try {
    if (played.piece !== 'r') return false
    const game = new Chess(afterFen)
    const file = played.to.charCodeAt(0) - 97
    const rooks = game.board().flat().filter((cell): cell is NonNullable<typeof cell> => !!cell && cell.color === played.color && cell.type === 'r' && cell.square.charCodeAt(0) - 97 === file)
    if (rooks.length < 2) return false
    const ranks = rooks.map((cell) => Number(cell.square[1])).sort((a, b) => a - b)
    for (let r = ranks[0] + 1; r < ranks[ranks.length - 1]; r++) {
      if (game.get(('abcdefgh'[file] + String(r)) as Square)) return false
    }
    return true
  } catch {
    return false
  }
}

/** La tour se place directement derrière un pion passé ami (règle de Tarrasch). */
export const rookBehindPassedPawn = (afterFen: string, played: PieceLike): boolean => {
  try {
    if (played.piece !== 'r') return false
    const game = new Chess(afterFen)
    const file = played.to[0]
    const rank = Number(played.to[1])
    const pawnRank = played.color === 'w' ? rank + 1 : rank - 1
    if (pawnRank < 1 || pawnRank > 8) return false
    const pawn = game.get((file + String(pawnRank)) as Square)
    if (!pawn || pawn.color !== played.color || pawn.type !== 'p') return false
    return isPassedPawn(afterFen, (file + String(pawnRank)) as Square, played.color)
  } catch {
    return false
  }
}

/** Prise à valeur égale alors qu'on mène déjà au matériel : l'échange favorable. */
export const favorableTrade = (played: PieceLike, beforeDiff: number): boolean =>
  !!played && !!played.captured && beforeDiff > 0 && PIECE_VALUE[played.captured] === PIECE_VALUE[played.piece]

/** Pièce prisonnière : attaquée par moins cher, toutes ses cases de fuite restent attaquées. */
export const findTrappedPiece = (afterFen: string, color: 'w' | 'b'): { square: Square; type: string } | null => {
  try {
    const game = new Chess(afterFen)
    const theirColor = otherColor(color)
    for (const cell of game.board().flat()) {
      if (!cell || cell.color !== color || cell.type === 'k' || cell.type === 'p') continue
      const attackers = game.attackers(cell.square, theirColor)
      const cheapest = Math.min(...attackers.map((sq) => PIECE_VALUE[game.get(sq)?.type ?? 'k']))
      if (attackers.length === 0 || cheapest >= PIECE_VALUE[cell.type]) continue
      const escapes = game.moves({ square: cell.square, verbose: true })
      if (escapes.length === 0) continue
      const allCovered = escapes.every((move) => game.attackers(move.to as Square, theirColor).length > 0)
      if (allCovered) return { square: cell.square, type: cell.type }
    }
    return null
  } catch {
    return null
  }
}

/** Nombre de pièces adverses distinctes qui visent les cases autour de notre roi. */
export const kingAttackersCount = (afterFen: string, color: 'w' | 'b'): number => {
  try {
    const game = new Chess(afterFen)
    const theirColor = otherColor(color)
    const king = game.board().flat().find((cell) => cell && cell.color === color && cell.type === 'k')
    if (!king) return 0
    const file = king.square.charCodeAt(0) - 97
    const rank = Number(king.square[1])
    const attackers = new Set<string>()
    for (let df = -1; df <= 1; df++) {
      for (let dr = -1; dr <= 1; dr++) {
        const f = file + df
        const r = rank + dr
        if (f < 0 || f > 7 || r < 1 || r > 8 || (df === 0 && dr === 0)) continue
        for (const sq of game.attackers(('abcdefgh'[f] + String(r)) as Square, theirColor)) {
          const piece = game.get(sq)
          if (piece && piece.type !== 'k') attackers.add(sq)
        }
      }
    }
    return attackers.size
  } catch {
    return 0
  }
}

/** Tour adverse postée sur notre 2e rangée : elle attaque les pions restés à la maison. */
export const enemyRookOnSecondRank = (afterFen: string, color: 'w' | 'b'): Square | null => {
  try {
    const game = new Chess(afterFen)
    const targetRank = color === 'w' ? '2' : '7'
    const rook = game.board().flat().find((cell) => cell && cell.color !== color && cell.type === 'r' && cell.square[1] === targetRank)
    return rook?.square ?? null
  } catch {
    return null
  }
}

/** Pièce mineure adverse installée dans notre camp, que nos pions ne pourront jamais chasser. */
export const enemyMinorInHole = (afterFen: string, color: 'w' | 'b'): { square: Square; type: string } | null => {
  try {
    const game = new Chess(afterFen)
    const board = game.board()
    const rows = color === 'w' ? [4, 3, 2] : [3, 4, 5]
    for (const row of rows) {
      for (let file = 1; file <= 6; file++) {
        const cell = board[row][file]
        if (!cell || cell.color === color || (cell.type !== 'n' && cell.type !== 'b')) continue
        const occupiedNear = board.flat().some((pawn) => pawn && pawn.color === color && pawn.type === 'p' && Math.abs(pawn.square.charCodeAt(0) - 97 - file) <= 1)
        if (occupiedNear) continue
        return { square: cell.square, type: cell.type }
      }
    }
    return null
  } catch {
    return null
  }
}

/** Danger de pat : on mène gros mais l'adversaire n'a presque plus de coups légaux. */
export const stalemateRiskMoves = (afterGame: Chess, diff: number): number | null => {
  try {
    if (diff < 5 || afterGame.isCheckmate()) return null
    const moves = afterGame.moves().length
    return moves >= 1 && moves <= 2 ? moves : null
  } catch {
    return null
  }
}

/** Majorité de pions sur une aile : renvoie l'aile ou null. */
export const pawnMajorityWing = (afterFen: string, color: 'w' | 'b'): 'queenside' | 'kingside' | null => {
  try {
    const game = new Chess(afterFen)
    const count = (c: 'w' | 'b', wing: 'q' | 'k') =>
      game.board().flat().filter((cell) => cell && cell.color === c && cell.type === 'p' && (wing === 'q' ? cell.square.charCodeAt(0) - 97 <= 3 : cell.square.charCodeAt(0) - 97 >= 4)).length
    if (count(color, 'q') - count(otherColor(color), 'q') >= 2) return 'queenside'
    if (count(color, 'k') - count(otherColor(color), 'k') >= 2) return 'kingside'
    return null
  } catch {
    return null
  }
}

/** Nombre d'îlots de pions (groupes de pions sur des fichiers non adjacents). */
export const pawnIslandCount = (afterFen: string, color: 'w' | 'b'): number => {
  try {
    const game = new Chess(afterFen)
    const files = [...new Set(game.board().flat().filter((cell): cell is NonNullable<typeof cell> => !!cell && cell.color === color && cell.type === 'p').map((cell) => cell.square.charCodeAt(0) - 97))].sort((a, b) => a - b)
    let islands = 0
    let prev = -2
    for (const file of files) {
      if (file !== prev + 1) islands += 1
      prev = file
    }
    return islands
  } catch {
    return 0
  }
}

/** Le roi est-il loin du centre en finale (distance de Tchebychev > 2) ? */
export const kingFarFromCenter = (afterFen: string, color: 'w' | 'b'): Square | null => {
  try {
    const game = new Chess(afterFen)
    const king = game.board().flat().find((cell) => cell && cell.color === color && cell.type === 'k')
    if (!king) return null
    const file = king.square.charCodeAt(0) - 97
    const rank = Number(king.square[1])
    const dist = Math.min(...[3, 4].flatMap((cf) => [3, 4].map((cr) => Math.max(Math.abs(file - cf), Math.abs(rank - cr)))))
    return dist > 2 ? king.square : null
  } catch {
    return null
  }
}

/** La tour prend une colonne devenue ouverte (aucun pion dessus). */
export const rookToOpenFile = (afterFen: string, played: PieceLike): boolean => {
  try {
    if (played.piece !== 'r') return false
    const game = new Chess(afterFen)
    const file = played.to.charCodeAt(0) - 97
    return !game.board().flat().some((cell) => cell && cell.type === 'p' && cell.square.charCodeAt(0) - 97 === file)
  } catch {
    return false
  }
}

/** Pièce mineure installée en terres ennemies, que les pions adverses ne pourront jamais chasser. */
export const minorOnStrongSquare = (afterFen: string, played: PieceLike): boolean => {
  try {
    if (played.piece !== 'n' && played.piece !== 'b') return false
    const game = new Chess(afterFen)
    const rank = Number(played.to[1])
    const file = played.to.charCodeAt(0) - 97
    if (played.color === 'w' ? rank < 4 : rank > 5) return false
    for (const pawn of game.board().flat()) {
      if (!pawn || pawn.color === played.color || pawn.type !== 'p') continue
      if (Math.abs(pawn.square.charCodeAt(0) - 97 - file) === 1) return false
    }
    return true
  } catch {
    return false
  }
}

/** Deux tours sur la même rangée, séparées uniquement par des cases vides. */
export const rooksConnected = (afterFen: string, color: 'w' | 'b'): boolean => {
  try {
    const game = new Chess(afterFen)
    const rooks = game.board().flat().filter((cell): cell is NonNullable<typeof cell> => !!cell && cell.color === color && cell.type === 'r')
    for (let i = 0; i < rooks.length; i++) {
      for (let j = i + 1; j < rooks.length; j++) {
        if (rooks[i].square[1] !== rooks[j].square[1]) continue
        const rank = rooks[i].square[1]
        const f1 = rooks[i].square.charCodeAt(0) - 97
        const f2 = rooks[j].square.charCodeAt(0) - 97
        const lo = Math.min(f1, f2)
        const hi = Math.max(f1, f2)
        let clear = true
        for (let f = lo + 1; f < hi; f++) {
          if (game.get(('abcdefgh'[f] + rank) as Square)) clear = false
        }
        if (clear) return true
      }
    }
    return false
  } catch {
    return false
  }
}

/** Compte les fous d'un camp. */
export const bishopCount = (fen: string, color: 'w' | 'b'): number => {
  try {
    const game = new Chess(fen)
    return game.board().flat().filter((cell) => cell && cell.color === color && cell.type === 'b').length
  } catch {
    return 0
  }
}

/** Pion passé ami directement bloqué par une pièce adverse. */
export const blockedPassedPawn = (afterFen: string, color: 'w' | 'b'): { pawn: Square; blocker: string; blockerSquare: Square } | null => {
  try {
    const game = new Chess(afterFen)
    for (const cell of game.board().flat()) {
      if (!cell || cell.color !== color || cell.type !== 'p') continue
      if (!isPassedPawn(afterFen, cell.square, color)) continue
      const file = cell.square[0]
      const rank = Number(cell.square[1])
      const aheadRank = color === 'w' ? rank + 1 : rank - 1
      if (aheadRank < 1 || aheadRank > 8) continue
      const blocker = game.get((file + String(aheadRank)) as Square)
      if (blocker && blocker.color !== color) return { pawn: cell.square, blocker: blocker.type, blockerSquare: (file + String(aheadRank)) as Square }
    }
    return null
  } catch {
    return null
  }
}

/** Fou gêné par ses propres pions (fou « mauvais ») : au moins 4 pions amis sur sa couleur. */
export const badBishopSquare = (afterFen: string, color: 'w' | 'b'): Square | null => {
  try {
    const game = new Chess(afterFen)
    for (const cell of game.board().flat()) {
      if (!cell || cell.color !== color || cell.type !== 'b') continue
      const file = cell.square.charCodeAt(0) - 97
      const rank = Number(cell.square[1])
      const parity = (file + rank) % 2
      const sameColorPawns = game.board().flat().filter((pawn) => {
        if (!pawn || pawn.color !== color || pawn.type !== 'p') return false
        return (pawn.square.charCodeAt(0) - 97 + Number(pawn.square[1])) % 2 === parity
      }).length
      if (sameColorPawns >= 4) return cell.square
    }
    return null
  } catch {
    return null
  }
}

/** Case du roi d'un camp. */
export const kingSquareOf = (game: Chess, color: 'w' | 'b'): Square | null => {
  for (const cell of game.board().flat()) {
    if (cell && cell.type === 'k' && cell.color === color) return cell.square
  }
  return null
}

/** Vrai si TOUTES les cases autour du roi sont occupées par ses propres pièces ou contrôlées par l'adversaire. */
export const kingNoAir = (fen: string, color: 'w' | 'b'): boolean => {
  try {
    const game = new Chess(fen)
    const kingSq = kingSquareOf(game, color)
    if (!kingSq) return false
    const enemy = otherColor(color)
    const file = kingSq.charCodeAt(0) - 97
    const rank = Number(kingSq[1])
    for (let df = -1; df <= 1; df++) {
      for (let dr = -1; dr <= 1; dr++) {
        if (df === 0 && dr === 0) continue
        const nf = file + df
        const nr = rank + dr
        if (nf < 0 || nf > 7 || nr < 1 || nr > 8) continue
        const sq = (String.fromCharCode(97 + nf) + String(nr)) as Square
        const occupant = game.get(sq)
        if (occupant && occupant.color === color) continue
        if (game.attackers(sq, enemy).length > 0) continue
        return false
      }
    }
    return true
  } catch {
    return false
  }
}

/** Course de pions : les deux camps ont un pion passé dont la route est libre, l'écart est serré. */
export const promotionRace = (
  afterFen: string,
  color: 'w' | 'b',
): { mine: { square: string; steps: number }; theirs: { square: string; steps: number } } | null => {
  try {
    const game = new Chess(afterFen)
    const best = { w: null as { square: string; steps: number } | null, b: null as { square: string; steps: number } | null }
    for (const cell of game.board().flat()) {
      if (!cell || cell.type !== 'p') continue
      const rank = Number(cell.square[1])
      const dist = cell.color === 'w' ? 8 - rank : rank - 1
      if (dist > 6) continue
      const dir = cell.color === 'w' ? 1 : -1
      let clear = true
      for (let step = 1; step <= dist; step++) {
        const blocker = game.get((cell.square[0] + String(rank + dir * step)) as Square)
        if (blocker && blocker.type === 'p') {
          clear = false
          break
        }
      }
      if (!clear) continue
      const entry = { square: cell.square, steps: dist }
      const current = best[cell.color]
      if (!current || entry.steps < current.steps) best[cell.color] = entry
    }
    const mine = best[color]
    const theirs = best[otherColor(color)]
    if (!mine || !theirs) return null
    if (Math.abs(mine.steps - theirs.steps) > 1) return null
    return { mine, theirs }
  } catch {
    return null
  }
}

/** Ma pièce attaque une pièce adverse plus précieuse et sans vraie défense. */
export const cheapUndefendedAttack = (
  afterGame: Chess,
  color: 'w' | 'b',
): { attackerSquare: Square; targetSquare: Square; targetType: string } | null => {
  try {
    const enemy = otherColor(color)
    for (const cell of afterGame.board().flat()) {
      if (!cell || cell.color !== enemy || cell.type === 'p' || cell.type === 'k') continue
      const targetValue = PIECE_VALUE[cell.type] ?? 0
      const cheaper = afterGame
        .attackers(cell.square, color)
        .filter((sq) => (PIECE_VALUE[afterGame.get(sq)?.type ?? 'p'] ?? 0) < targetValue)
      if (cheaper.length === 0) continue
      const defenders = afterGame.attackers(cell.square, enemy)
      const onlyKing = defenders.length > 0 && defenders.every((sq) => afterGame.get(sq)?.type === 'k')
      if (defenders.length > 0 && !onlyKing) continue
      if (onlyKing && cheaper.every((sq) => afterGame.attackers(sq, color).length === 0)) continue
      const cheapest = cheaper.sort(
        (a, b) => (PIECE_VALUE[afterGame.get(a)?.type ?? 'p'] ?? 0) - (PIECE_VALUE[afterGame.get(b)?.type ?? 'p'] ?? 0),
      )[0]
      return { attackerSquare: cheapest, targetSquare: cell.square, targetType: cell.type }
    }
    return null
  } catch {
    return null
  }
}

/** Fichier avec uniquement des pions adverses où une de mes tours est déjà postée. */
export const semiOpenRookFile = (afterFen: string, color: 'w' | 'b'): string | null => {
  try {
    const game = new Chess(afterFen)
    for (const cell of game.board().flat()) {
      if (!cell || cell.color !== color || cell.type !== 'r') continue
      const file = cell.square[0]
      const pawns = game.board().flat().filter((p) => p && p.type === 'p' && p.square[0] === file)
      if (pawns.length === 0) continue
      if (pawns.every((p) => p!.color !== color)) return file
    }
    return null
  } catch {
    return null
  }
}

