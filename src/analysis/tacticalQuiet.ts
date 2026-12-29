import { Chess } from 'chess.js'
import { playUci } from './tacticalPatterns'
import { detectNewlyHangingPiecesAfterMove } from './tacticalThemes'

export interface QuietMoveCandidate {
  moveUci: string
  /** Menace concrète créée par le coup silencieux. */
  reason: 'hanging-threat' | 'mate-threat' | 'promotion-threat'
}

/** Le camp du joueur a-t-il un mat en un coup ? (après son coup, c'est l'adversaire au trait : on inverse.) */
function hasMateInOne(position: Chess): boolean {
  const fields = position.fen().trim().split(/\s+/)
  fields[1] = fields[1] === 'w' ? 'b' : 'w'
  fields[3] = '-'
  let flipped
  try {
    flipped = new Chess(fields.join(' '))
  } catch {
    return false
  }
  for (const move of flipped.moves({ verbose: true })) {
    flipped.move(move)
    const mate = flipped.isCheckmate()
    flipped.undo()
    if (mate) return true
  }
  return false
}

/** La promotion est-elle devenue possible alors qu'elle ne l'était pas avant le coup ? */
function createsPromotionThreat(before: Chess, after: Chess): boolean {
  return !hasPromotionMove(before) && hasPromotionMove(after)
}

function hasPromotionMove(position: Chess): boolean {
  const fields = position.fen().trim().split(/\s+/)
  fields[1] = fields[1] === 'w' ? 'b' : 'w'
  fields[3] = '-'
  let flipped
  try {
    flipped = new Chess(fields.join(' '))
  } catch {
    return false
  }
  return flipped.moves({ verbose: true }).some((move) => Boolean(move.promotion))
}

/**
 * Détecte un coup silencieux (ni échec, ni capture) qui crée une menace
 * concrète : une pièce adverse devient nouvellement en prise, ou une menace
 * de mat, ou une promotion nouvellement possible. Détection conservative,
 * pas une preuve d'amélioration positionnelle.
 */
export function detectQuietMoveAfterMove(fen: string, uci?: string): QuietMoveCandidate | null {
  if (!uci || uci.length < 4) return null
  const played = playUci(fen, uci)
  if (!played) return null
  if (played.moved.isCapture() || played.after.isCheck()) return null
  const moveUci = `${played.from}${played.to}${played.moved.promotion ?? ''}`
  if (detectNewlyHangingPiecesAfterMove(fen, uci)) return { moveUci, reason: 'hanging-threat' }
  if (!hasMateInOne(played.before) && hasMateInOne(played.after)) return { moveUci, reason: 'mate-threat' }
  if (createsPromotionThreat(played.before, played.after)) return { moveUci, reason: 'promotion-threat' }
  return null
}
