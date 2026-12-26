import { Chess, type Square } from 'chess.js'
import { loadGames } from '../data/games'

export interface ThreatOption {
  square: string
  piece: string
}

export interface ThreatExercise {
  id: string
  fen: string
  opponent: string
  targetSquare: string
  targetPiece: string
  options: ThreatOption[]
}

const PIECE_VALUES: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }
const PIECE_NAMES: Record<string, { fr: string; en: string }> = {
  p: { fr: 'Pion', en: 'Pawn' },
  n: { fr: 'Cavalier', en: 'Knight' },
  b: { fr: 'Fou', en: 'Bishop' },
  r: { fr: 'Tour', en: 'Rook' },
  q: { fr: 'Dame', en: 'Queen' },
}

function legalCaptureExists(fen: string, from: string, target: string, enemy: 'w' | 'b'): boolean {
  try {
    const fields = fen.split(' ')
    fields[1] = enemy
    // En passant belongs to the original side to move; it is irrelevant to this hypothetical reply.
    fields[3] = '-'
    const position = new Chess(fields.join(' '))
    return position.moves({ square: from as Square, verbose: true })
      .some((move) => move.to === target && !!move.captured)
  } catch {
    return false
  }
}

/**
 * Builds conservative "what is attacked?" drills from the positions at which
 * the player was about to move in their own games. A target must be attacked,
 * undefended, and capturable by a legal enemy move in a hypothetical reply.
 * Ambiguous positions are deliberately discarded.
 */
export function buildThreatExercises(games = loadGames()): ThreatExercise[] {
  const exercises: ThreatExercise[] = []
  const seen = new Set<string>()

  for (const game of games) {
    for (const move of game.moves ?? []) {
      if (!move.fen) continue
      try {
        const position = new Chess(move.fen)
        // The player is already in check: this is a check-response exercise, not a quiet threat scan.
        if (position.isCheck()) continue
        const player = position.turn()
        const enemy = player === 'w' ? 'b' : 'w'
        const enemyPositionFields = move.fen.split(' ')
        enemyPositionFields[1] = enemy
        enemyPositionFields[3] = '-'
        const enemyPosition = new Chess(enemyPositionFields.join(' '))
        const boardPieces = position.board().flat().filter((piece) => piece && piece.color === player && piece.type !== 'k')
        const threats: Array<{ square: string; type: string }> = []

        for (const piece of boardPieces) {
          if (!piece || PIECE_VALUES[piece.type] < 3) continue
          const attackers = position.attackers(piece.square, enemy)
          if (attackers.length === 0) continue
          const defenders = position.attackers(piece.square, player)
          if (defenders.length > 0) continue
          const canCapture = attackers.some((from) => enemyPosition.moves({ square: from, verbose: true })
            .some((candidate) => candidate.to === piece.square && !!candidate.captured))
          if (canCapture) threats.push({ square: piece.square, type: piece.type })
        }

        // If more than one undefended piece is capturable, the question has multiple answers.
        if (threats.length !== 1) continue
        const target = threats[0]
        const id = move.fen + '|' + target.square
        if (seen.has(id)) continue

        const distractors = boardPieces
          .filter((piece) => piece && piece.square !== target.square)
          .map((piece) => ({ square: piece!.square, piece: piece!.type }))
          .sort((a, b) => a.square.localeCompare(b.square))
          .slice(0, 3)
        if (distractors.length < 2) continue

        const options = [
          { square: target.square, piece: target.type },
          ...distractors,
        ].sort((a, b) => a.square.localeCompare(b.square))

        seen.add(id)
        exercises.push({
          id,
          fen: move.fen,
          opponent: game.opponent,
          targetSquare: target.square,
          targetPiece: target.type,
          options,
        })
      } catch {
        // Old or incomplete FENs are skipped without interrupting the other games.
      }
    }
  }

  return exercises
}

export function threatOptionLabel(option: ThreatOption, language: 'fr' | 'en'): string {
  const name = PIECE_NAMES[option.piece]?.[language] ?? option.piece.toUpperCase()
  return `${name} en ${option.square}`
}
