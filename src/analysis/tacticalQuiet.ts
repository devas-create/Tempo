import { playUci } from './tacticalPatterns'
import { detectNewlyHangingPiecesAfterMove } from './tacticalThemes'

export interface QuietMoveCandidate {
  moveUci: string
  /** Menace concrète créée par le coup silencieux. */
  reason: 'hanging-threat'
}

/**
 * Détecte un coup silencieux (ni échec, ni capture) qui crée une menace
 * concrète : une pièce adverse devient nouvellement en prise. Détection
 * conservative, pas une preuve d'amélioration positionnelle.
 */
export function detectQuietMoveAfterMove(fen: string, uci?: string): QuietMoveCandidate | null {
  if (!uci || uci.length < 4) return null
  const played = playUci(fen, uci)
  if (!played) return null
  if (played.moved.isCapture() || played.after.isCheck()) return null
  if (!detectNewlyHangingPiecesAfterMove(fen, uci)) return null
  return {
    moveUci: `${played.from}${played.to}${played.moved.promotion ?? ''}`,
    reason: 'hanging-threat',
  }
}
