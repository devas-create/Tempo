import { Chess } from 'chess.js'
import { findTrappedPiece, otherColor } from './moveDetectors'
import { playUci } from './tacticalPatterns'

export interface TrappedPieceCandidate {
  moveUci: string
  square: string
  type: string
  /** Camp dont la pièce est piégée (adversaire du coup joué). */
  side: 'white' | 'black'
}

/**
 * Détecte une pièce adverse nouvellement piégée après un coup candidat :
 * attaquée par une pièce moins chère, toutes ses cases de fuite couvertes,
 * et pas déjà piégée avant le coup. Détection géométrique conservative,
 * pas une preuve de gain forcé.
 */
export function detectTrappedPieceAfterMove(fen: string, uci?: string): TrappedPieceCandidate | null {
  if (!uci || uci.length < 4) return null
  const played = playUci(fen, uci)
  if (!played) return null
  const opponent = otherColor(played.color)
  const after = findTrappedPiece(played.after.fen(), opponent)
  if (!after) return null
  // chess.js ne génère les coups que pour le camp au trait : pour comparer
  // avec l'état avant, on donne le trait au camp piégé. Si cette position
  // est illégale, on ne peut pas établir que le piège est nouveau et on
  // ne détecte rien (choix conservative pour éviter les faux positifs).
  const fields = fen.trim().split(/\s+/)
  fields[1] = opponent
  const beforeFen = fields.join(' ')
  try {
    new Chess(beforeFen)
  } catch {
    return null
  }
  const before = findTrappedPiece(beforeFen, opponent)
  if (before && before.square === after.square) return null
  return {
    moveUci: `${played.from}${played.to}${played.moved.promotion ?? ''}`,
    square: after.square,
    type: after.type,
    side: opponent === 'w' ? 'white' : 'black',
  }
}
