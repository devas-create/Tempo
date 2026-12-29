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
 * Deuxième forme, par échec : le coup attire le roi adverse sur la case
 * offerte (le roi peut y capturer), et après cette capture mon camp a un
 * échec qui poursuit le roi attiré (Rxh6+ Kxh6, puis Qh4+).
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
  const moveUci = `${played.from}${played.to}${played.moved.promotion ?? ''}`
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
        return { moveUci, square: to, punishingCapture: `${from}${to}` }
      }
    } catch {
      // Capture illégale (exe. roi adverse exposé) : on ignore.
    }
  }
  // Attraction du roi : le roi peut capturer l'offre, et le roi attiré
  // encaisse ensuite un échec de mon camp.
  if (!played.after.isCheckmate() && played.after.isCheck()) {
    const king = played.after.board().flat().find(
      (piece) => piece?.type === 'k' && piece.color === opponent,
    )
    if (king && opponentAttackers.includes(king.square)) {
      try {
        const lure = new Chess(played.after.fen())
        lure.move({ from: king.square, to })
        const keepsPressing = lure.moves({ verbose: true }).some((move) => {
          lure.move(move)
          const check = lure.isCheck()
          lure.undo()
          return check
        })
        if (keepsPressing) return { moveUci, square: to, punishingCapture: `${king.square}${to}` }
      } catch {
        // Capture du roi illégale (case défendue) : pas d'attraction du roi.
      }
    }
  }
  return null
}
