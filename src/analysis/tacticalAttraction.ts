import { Chess } from 'chess.js'
import { otherColor } from './moveDetectors'
import { isSafe, playUci } from './tacticalPatterns'

export interface AttractionCandidate {
  moveUci: string
  /** Case offerte : la pièce jouée peut y être capturée. */
  square: string
  /** Capture adverse qui laisse la pièce capturée vulnérable. */
  punishingCapture: string
}

/**
 * Détecte une attraction (decoy) : le coup offre une pièce sur une case
 * où l'adversaire peut la capturer, et au moins une de ces captures laisse
 * la pièce capturée vulnérable (attaquée par une pièce moins chère ou non
 * défendue). La pièce offerte était en sécurité avant le coup.
 * Détection géométrique conservative : elle ne prouve pas que l'adversaire
 * jouera cette capture.
 */
export function detectAttractionAfterMove(fen: string, uci?: string): AttractionCandidate | null {
  if (!uci || uci.length < 4) return null
  const played = playUci(fen, uci)
  if (!played) return null
  const mover = played.color
  const opponent = otherColor(mover)
  const to = played.to
  // La pièce offerte doit être en prise sur sa case d'arrivée.
  const opponentAttackers = played.after.attackers(to, opponent)
  if (opponentAttackers.length === 0) return null
  // Offre délibérée : la pièce était en sécurité sur sa case de départ.
  if (!isSafe(played.before, played.from, mover)) return null
  for (const from of opponentAttackers) {
    try {
      const capture = new Chess(played.after.fen())
      capture.move({ from, to })
      if (!isSafe(capture, to, opponent)) {
        return {
          moveUci: `${played.from}${played.to}${played.moved.promotion ?? ''}`,
          square: to,
          punishingCapture: `${from}${to}`,
        }
      }
    } catch {
      // Capture illégale (exe. roi adverse exposé) : on ignore.
    }
  }
  return null
}
