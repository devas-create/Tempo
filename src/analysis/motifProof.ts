import { Chess, type Square } from 'chess.js'
import { followLine } from './claimProof'
import { playUci } from './tacticalPatterns'
import { detectDeflectionAfterMove } from './tacticalDeflection'
import { detectDiscoveredAttackAfterMove, detectSkewerAfterMove } from './tacticalPatterns'
import { detectForkAfterMove, detectNewlyHangingPiecesAfterMove } from './tacticalThemes'
import { capturesPinnedPiece, checkUsesPin, detectPinsAfterMove, mateReliesOnPin } from './tacticalPins'
import { detectOverloadedAfterMove } from './tacticalOverload'
import { detectTrappedPieceAfterMove } from './tacticalTrapped'
import type { DiagnosticThemeId } from './skillDiagnostics'

/**
 * Reconnaître la forme d'un motif ne prouve pas qu'il marche. Un motif n'est retenu que si la
 * variante du moteur le montre : la pièce visée finit bien par être prise et le bilan matériel
 * est positif (ou la variante finit par un mat).
 */

const CHECKING_MOTIFS: ReadonlySet<DiagnosticThemeId> = new Set(['fork', 'skewer', 'discovered-attack'])

/** Le coup d'indice `index` de la variante donne-t-il échec ? */
function givesCheck(fen: string, pv: string[], index: number): boolean {
  if (index >= pv.length) return false
  const position = new Chess(fen)
  for (const uci of pv.slice(0, index + 1)) position.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
  return position.isCheck()
}

/** La pièce posée sur `square` avant le coup d'indice `from` est-elle prise ensuite par mon camp ? */
function capturedLater(fen: string, pv: string[], from: number, square: string): boolean {
  const position = new Chess(fen)
  const me = position.turn()
  let target = square
  for (let i = 0; i < pv.length; i += 1) {
    const move = position.move({ from: pv[i].slice(0, 2), to: pv[i].slice(2, 4), promotion: pv[i][4] })
    if (i < from) continue
    if (move.color === me) {
      if (move.captured && move.to === target) return true
    } else if (move.from === target) {
      target = move.to
    }
  }
  return false
}

/** Cases des pièces adverses que le motif menace, au moment où mon coup le crée. */
function motifTargets(fen: string, uci: string, theme: DiagnosticThemeId): string[] {
  const played = playUci(fen, uci)
  if (!played) return []
  const enemyPiece = (square: string) => {
    const piece = played.after.get(square as Square)
    return Boolean(piece && piece.color !== played.color && piece.type !== 'k')
  }
  switch (theme) {
    case 'fork': return (detectForkAfterMove(fen, uci)?.targets ?? []).filter(enemyPiece)
    case 'pin': return detectPinsAfterMove(fen, uci).filter((pin) => pin.pinner === uci.slice(2, 4)).flatMap((pin) => [pin.pinned, pin.target]).filter(enemyPiece)
    case 'skewer': {
      const skewer = detectSkewerAfterMove(fen, uci)
      return skewer ? [skewer.front, skewer.back].filter(enemyPiece) : []
    }
    case 'discovered-attack': return (detectDiscoveredAttackAfterMove(fen, uci)?.targets ?? []).filter(enemyPiece)
    case 'trapped-piece': {
      const trapped = detectTrappedPieceAfterMove(fen, uci)
      return trapped ? [trapped.square] : []
    }
    case 'overload': {
      const over = detectOverloadedAfterMove(fen, uci)
      return over ? [over.square, ...over.targets.map((item) => item.square)] : []
    }
    case 'deflection': {
      const deflection = detectDeflectionAfterMove(fen, uci)
      return deflection ? [deflection.targetSquare] : []
    }
    case 'quiet-move': {
      if (!detectNewlyHangingPiecesAfterMove(fen, uci)) return []
      return played.after.board().flat()
        .filter((piece) => piece && piece.color !== played.color && piece.type !== 'k'
          && played.after.isAttacked(piece.square, played.color))
        .map((piece) => piece!.square)
    }
    default: return []
  }
}

/**
 * `index` : position, dans la variante, du coup (de mon camp) qui crée le motif.
 * Renvoie false dès que la variante ne montre pas le motif aboutir.
 */
export function motifProven(fen: string, pv: string[] | undefined, index: number, theme: DiagnosticThemeId): boolean {
  if (!pv?.length || index >= pv.length) return false
  try {
    const position = new Chess(fen)
    const me = position.turn()
    const line = followLine(fen, pv, me)
    if (line.mated === me) return false
    const wins = line.mated !== null || line.gain >= 1
    if (!wins) return false
    for (const uci of pv.slice(0, index)) position.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
    const at = position.fen()
    const move = pv[index]
    switch (theme) {
      // Le gain global de la variante ne suffit pas à prouver un motif :
      // vérifier que le coup à cet index réalise bien la promotion ou le double échec.
      case 'mate':
        return line.mated !== null
      case 'promotion': {
        const played = playUci(at, move)
        return Boolean(played?.moved.promotion)
      }
      case 'double-check': {
        const played = playUci(at, move)
        if (!played || !played.after.isCheck()) return false
        const enemyKing = played.after.board().flat().find(
          (piece) => piece?.type === 'k' && piece.color !== me,
        )
        return Boolean(enemyKing && played.after.attackers(enemyKing.square, me).length >= 2)
      }
      case 'attraction': {
        // La pièce offerte doit être prise, puis celui qui l'a prise doit tomber (ou être maté).
        const offered = move.slice(2, 4)
        const reply = pv[index + 1]
        if (!reply || reply.slice(2, 4) !== offered) return false
        // Ou bien l'offre acceptée ouvre une suite d'échecs (roi attiré) : le gain de la variante la paie.
        return line.mated !== null || capturedLater(fen, pv, index + 2, offered) || givesCheck(fen, pv, index + 2)
      }
      default: {
        // Forme présente, variante gagnante et échec donné par le coup du motif : la suite est forcée,
        // même si le matériel tombe ailleurs que sur les pièces visées. Mesuré (npm run bench) :
        // accepter aussi tout mat, ou le clouage, ajoutait surtout de fausses alertes.
        if (CHECKING_MOTIFS.has(theme) && playUci(at, move)?.after.isCheck()) return true
        // Une prise de la pièce clouée prouve le clouage : la variante gagnante passe par elle.
        // Une prise quelconque à côté d'un clouage ne prouve rien : trop de bruit mesuré au labo.
        if (theme === 'pin') {
          if (capturesPinnedPiece(at, move)) return true
          // Un mat qui ne tient que par le clouage prouve le clouage.
          if (mateReliesOnPin(at, move)) return true
          // Un échec que la pièce clouée ne peut pas prendre : la variante qui gagne le prouve.
          if (checkUsesPin(at, move)) return true
        }
        return motifTargets(at, move, theme).some((square) => capturedLater(fen, pv, index, square))
      }
    }
  } catch {
    return false
  }
}
