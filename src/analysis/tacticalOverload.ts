import { findOverloaded, otherColor } from './moveDetectors'
import { playUci } from './tacticalPatterns'

export interface OverloadedPieceCandidate {
  moveUci: string
  square: string
  type: string
  targets: { type: string; square: string }[]
  /** Camp dont la pièce est surchargée (adversaire du coup joué). */
  side: 'white' | 'black'
}

/**
 * Détecte une pièce adverse devenant surchargée après un coup candidat :
 * elle défend au moins deux cibles attaquées à la fois, et n'était pas
 * déjà surchargée avant le coup. Détection géométrique conservative,
 * pas une preuve de gain forcé.
 */
export function detectOverloadedAfterMove(fen: string, uci?: string): OverloadedPieceCandidate | null {
  if (!uci || uci.length < 4) return null
  const played = playUci(fen, uci)
  if (!played) return null
  const opponent = otherColor(played.color)
  const before = findOverloaded(fen, opponent)
  const after = findOverloaded(played.after.fen(), opponent)
  if (!after) return null
  if (before && before.square === after.square) return null
  return {
    moveUci: `${played.from}${played.to}${played.moved.promotion ?? ''}`,
    square: after.square,
    type: after.type,
    targets: after.targets,
    side: opponent === 'w' ? 'white' : 'black',
  }
}
