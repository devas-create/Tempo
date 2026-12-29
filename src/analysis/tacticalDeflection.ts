import { Chess, type Color, type Square } from 'chess.js'
import { otherColor } from './moveDetectors'
import { playUci } from './tacticalPatterns'

export interface DeflectionCandidate {
  moveUci: string
  defenderSquare: string
  defenderType: string
  targetSquare: string
  side: 'white' | 'black'
}

function hasPiece(position: Chess, square: Square, type: string, color: Color): boolean {
  const piece = position.get(square)
  return piece?.type === type && piece.color === color
}

function defensiveTargets(position: Chess, defender: Square, color: Color): Square[] {
  const piece = position.get(defender)
  if (!piece || piece.color !== color || piece.type === 'k') return []
  const targets: Square[] = []
  for (const row of position.board()) {
    for (const target of row) {
      if (!target || target.color !== color || target.square === defender || target.type === 'k') continue
      if (position.attackers(target.square, color).includes(defender)) targets.push(target.square)
    }
  }
  return targets
}

/** Cases que `defender` défend, si on le retire du plateau. */
function soleDefendedTargets(position: Chess, defender: Square, mover: Color, color: Color): Square[] {
  const piece = position.get(defender)
  if (!piece || piece.color !== color || piece.type === 'k') return []
  const without = new Chess(position.fen())
  without.remove(defender)
  const targets: Square[] = []
  for (const row of position.board()) {
    for (const target of row) {
      if (!target || target.color !== color || target.square === defender || target.type === 'k') continue
      if (!position.attackers(target.square, color).includes(defender)) continue
      // Défenseur unique : sans lui, la cible est attaquée par moi et plus défendue.
      if (without.attackers(target.square, mover).length > 0 && without.attackers(target.square, color).length === 0) {
        targets.push(target.square)
      }
    }
  }
  return targets
}

/**
 * Détecte une déviation (détournement) : par échec, le coup attaque
 * nouvellement une pièce adverse qui défend seule une cible de mon camp,
 * si bien que cette pièce doit quitter son poste.
 *
 * Deux vérifications, de la plus stricte à la plus large :
 * 1. déviation forcée — toute réponse légale de l'adversaire est un coup du
 *    défenseur, et la cible tombe ensuite (modèle historique) ;
 * 2. déviation géométrique — le défenseur est nouvellement attaqué et reste
 *    le seul défenseur de la cible, qui est elle-même attaquée par moi.
 */
export function detectDeflectionAfterMove(fen: string, uci?: string): DeflectionCandidate | null {
  if (!uci || uci.length < 4) return null
  try {
    const played = playUci(fen, uci)
    if (!played || !played.after.isCheck() || played.after.isCheckmate()) return null
    const mover = played.color
    const opponent = otherColor(mover)
    const replies = played.after.moves({ verbose: true })
    if (replies.length === 0) return null

    for (const row of played.before.board()) {
      for (const piece of row) {
        if (!piece || piece.color !== opponent || piece.type === 'k') continue
        const defender = piece.square
        if (played.before.attackers(defender, mover).length > 0) continue
        if (played.after.attackers(defender, mover).length === 0) continue

        for (const target of defensiveTargets(played.before, defender, opponent)) {
          const targetPiece = played.before.get(target)
          if (!targetPiece || !hasPiece(played.after, target, targetPiece.type, opponent)) continue
          let valid = true
          let validReplies = 0

          for (const reply of replies) {
            if (reply.from !== defender) {
              valid = false
              break
            }
            const afterReply = new Chess(played.after.fen())
            try {
              afterReply.move(reply)
            } catch {
              valid = false
              break
            }
            if (!hasPiece(afterReply, reply.to, piece.type, opponent)) {
              valid = false
              break
            }
            if (!hasPiece(afterReply, target, targetPiece.type, opponent)) {
              valid = false
              break
            }
            if (afterReply.attackers(target, mover).length === 0 || afterReply.attackers(target, opponent).length > 0) {
              valid = false
              break
            }
            validReplies += 1
          }

          if (valid && validReplies === replies.length) {
            return {
              moveUci: `${played.from}${played.to}${played.moved.promotion ?? ''}`,
              defenderSquare: defender,
              defenderType: piece.type,
              targetSquare: target,
              side: opponent === 'w' ? 'white' : 'black',
            }
          }
        }
      }
    }

    // Modèle géométrique : le défenseur attaqué est le seul défenseur d'une
    // cible que j'attaque déjà. On ne force pas la preuve (c'est une pièce
    // candidate) : la preuve causale reste le travail de motifProven.
    for (const row of played.after.board()) {
      for (const piece of row) {
        if (!piece || piece.color !== opponent || piece.type === 'k') continue
        const defender = piece.square
        if (played.before.attackers(defender, mover).length > 0) continue
        if (played.after.attackers(defender, mover).length === 0) continue
        for (const target of soleDefendedTargets(played.after, defender, mover, opponent)) {
          if (played.after.attackers(target, mover).length === 0) continue
          return {
            moveUci: `${played.from}${played.to}${played.moved.promotion ?? ''}`,
            defenderSquare: defender,
            defenderType: piece.type,
            targetSquare: target,
            side: opponent === 'w' ? 'white' : 'black',
          }
        }
      }
    }
  } catch {
    return null
  }
  return null
}
