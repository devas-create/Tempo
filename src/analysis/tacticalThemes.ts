import { Chess, type Square } from 'chess.js'
import type { AnalyzedGame, MoveRecord } from '../data/games'
import { isSafe, playUci, value } from './tacticalPatterns'
import { winPercent } from './winPercent'

export interface ForkCandidate {
  moveUci: string
  attacker: string
  targets: string[]
}

export interface ForkObservation {
  gameId: string
  ply: number
  status: 'found' | 'missed'
  played?: ForkCandidate
  best?: ForkCandidate
}

export interface TacticalThemeReport {
  themeId: 'fork'
  observations: ForkObservation[]
  found: number
  missed: number
  opportunities: number
}

/**
 * Détecte une fourchette après un coup candidat : la pièce jouée attaque au moins deux cibles
 * qui « valent le coup » (le roi, une pièce plus chère qu'elle, ou une pièce importante non
 * défendue) et elle reste en sécurité sur sa case. Ce n'est pas une preuve de gain forcé :
 * clouages et coups intermédiaires peuvent encore changer l'issue.
 */
export function detectForkAfterMove(fen: string, uci?: string): ForkCandidate | null {
  if (!uci || uci.length < 4) return null

  try {
    const played = playUci(fen, uci)
    if (!played) return null
    const chess = played.after
    const from = uci.slice(0, 2)
    const to = uci.slice(2, 4)

    const board = chess.board()
    const file = to.charCodeAt(0) - 97
    const rank = Number(to[1])
    const row = 8 - rank
    const attacker = board[row]?.[file]
    if (!attacker || attacker.type === 'k') return null

    const attackerValue = value(attacker.type)
    const targets: string[] = []
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const target = board[r][f]
        if (!target || target.color === attacker.color) continue
        if (!pieceAttacks(attacker.type, attacker.color, file, rank, f, 8 - r, board)) continue
        const targetSquare = (String.fromCharCode(97 + f) + String(8 - r)) as Square
        const worthIt =
          target.type === 'k' ||
          value(target.type) > attackerValue ||
          (value(target.type) >= 3 && chess.attackers(targetSquare, target.color).length === 0)
        if (worthIt) targets.push(targetSquare)
      }
    }

    if (targets.length < 2 || !isSafe(chess, to as Square, attacker.color)) return null
    return { moveUci: from + to + (uci[4] ?? ''), attacker: to, targets }
  } catch {
    return null
  }
}


export interface DoubleCheckCandidate {
  moveUci: string
  kingSquare: string
  attackers: string[]
}

/**
 * Détecte un échec double légal après un coup candidat.
 * chess.js valide le coup et confirme l'échec ; le comptage géométrique
 * identifie les deux pièces attaquantes, sans évaluer la qualité stratégique.
 */
export function detectDoubleCheckAfterMove(fen: string, uci?: string): DoubleCheckCandidate | null {
  if (!uci || uci.length < 4) return null
  try {
    const played = playUci(fen, uci)
    if (!played || !played.after.isCheck()) return null
    const chess = played.after
    const moved = played.moved

    const board = chess.board()
    const kingColor = chess.turn()
    let kingSquare = ''
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const piece = board[r][f]
        if (piece?.type === 'k' && piece.color === kingColor) {
          kingSquare = String.fromCharCode(97 + f) + String(8 - r)
        }
      }
    }
    if (!kingSquare) return null

    const kingFile = kingSquare.charCodeAt(0) - 97
    const kingRank = Number(kingSquare[1])
    const attackers: string[] = []
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const piece = board[r][f]
        if (!piece || piece.color !== moved.color) continue
        if (pieceAttacks(piece.type, piece.color, f, 8 - r, kingFile, kingRank, board)) {
          attackers.push(String.fromCharCode(97 + f) + String(8 - r))
        }
      }
    }
    if (attackers.length < 2) return null
    return { moveUci: moved.from + moved.to + (moved.promotion ?? ''), kingSquare, attackers }
  } catch {
    return null
  }
}

export function detectTacticalThemes(games: AnalyzedGame[]): TacticalThemeReport {
  const observations: ForkObservation[] = []

  for (const game of games) {
    for (const move of game.moves ?? []) {
      if (!move.fen) continue
      const best = detectForkAfterMove(move.fen, move.bestUci)
      const playedUci = move.playedUci ?? sanToUci(move)
      const played = detectForkAfterMove(move.fen, playedUci)

      // Une fourchette qui coûte cher (≥ 10 points de chances de gain) n'est pas « trouvée ».
      const mine = (cp: number) => winPercent(game.color === 'white' ? cp : -cp)
      const costly = playedUci !== move.bestUci && mine(move.beforeCp) - mine(move.afterCp) >= 10

      if (played && !costly) {
        observations.push({ gameId: game.id, ply: move.ply, status: 'found', played, best: best ?? undefined })
      } else if (best && (!played || costly)) {
        observations.push({ gameId: game.id, ply: move.ply, status: 'missed', best })
      }
    }
  }

  const found = observations.filter((item) => item.status === 'found').length
  const missed = observations.filter((item) => item.status === 'missed').length
  return { themeId: 'fork', observations, found, missed, opportunities: found + missed }
}

function sanToUci(move: MoveRecord): string | undefined {
  if (!move.fen) return undefined
  try {
    const result = new Chess(move.fen).move(move.san)
    return result ? result.from + result.to + (result.promotion ?? '') : undefined
  } catch {
    return undefined
  }
}

function pieceAttacks(
  type: string,
  color: 'w' | 'b',
  fromFile: number,
  fromRank: number,
  toFile: number,
  toRank: number,
  board: ReturnType<Chess['board']>,
): boolean {
  const df = toFile - fromFile
  const dr = toRank - fromRank
  const adf = Math.abs(df)
  const adr = Math.abs(dr)

  if (type === 'n') return (adf === 1 && adr === 2) || (adf === 2 && adr === 1)
  if (type === 'k') return Math.max(adf, adr) === 1
  if (type === 'p') return adf === 1 && dr === (color === 'w' ? 1 : -1)

  const diagonal = adf === adr && adf > 0
  const straight = (df === 0) !== (dr === 0)
  if (type === 'b' && !diagonal) return false
  if (type === 'r' && !straight) return false
  if (type === 'q' && !diagonal && !straight) return false
  if (!diagonal && !straight) return false

  const stepFile = Math.sign(df)
  const stepRank = Math.sign(dr)
  let f = fromFile + stepFile
  let r = fromRank + stepRank
  while (f !== toFile || r !== toRank) {
    if (board[8 - r]?.[f]) return false
    f += stepFile
    r += stepRank
  }
  return true
}


export interface HangingPieceCandidate {
  moveUci: string
  exposed: string[]
}

/**
 * Repère les pièces non royales du joueur qui deviennent attaquées et non
 * défendues après un coup. C'est un signal géométrique conservateur, pas une
 * preuve qu'une pièce sera effectivement gagnée : les clouages et les échanges
 * forcés nécessitent une analyse de variante plus complète.
 */
export function detectNewlyHangingPiecesAfterMove(fen: string, uci?: string): HangingPieceCandidate | null {
  if (!uci || uci.length < 4) return null
  try {
    const played = playUci(fen, uci)
    if (!played) return null
    const before = played.before
    const movingColor = before.turn()
    const wasLoose = new Set<string>()
    const isLoose = (position: Chess, square: string, color: 'w' | 'b') => {
      const piece = position.get(square as import('chess.js').Square)
      return !!piece && piece.color === color && piece.type !== 'k'
        && position.isAttacked(square as import('chess.js').Square, color === 'w' ? 'b' : 'w')
        && !position.isAttacked(square as import('chess.js').Square, color)
    }
    for (const row of before.board()) {
      for (const piece of row) {
        if (!piece || piece.color !== movingColor || piece.type === 'k') continue
        if (isLoose(before, piece.square, movingColor)) wasLoose.add(piece.square)
      }
    }

    const movingPieceWasLoose = isLoose(before, uci.slice(0, 2), movingColor)
    const after = played.after
    const moved = played.moved
    if (after.isCheck()) return null

    const exposed: string[] = []
    for (const row of after.board()) {
      for (const piece of row) {
        if (!piece || piece.color !== movingColor || piece.type === 'k') continue
        if (piece.square === uci.slice(2, 4) && movingPieceWasLoose) continue
        if (!wasLoose.has(piece.square) && isLoose(after, piece.square, movingColor)) {
          exposed.push(piece.square)
        }
      }
    }
    return exposed.length ? { moveUci: moved.from + moved.to + (moved.promotion ?? ''), exposed } : null
  } catch {
    return null
  }
}
