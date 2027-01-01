import { Chess, type Square } from 'chess.js'
import type { Lang } from '../i18n'
import type { LineOutcome } from './claimProof'
import { aPiece, myPiece, agree } from './explanationText'

/**
 * La cause d'une perte, en une phrase. Elle n'est donnée que si la variante du moteur prouve la
 * perte ET que la première réponse adverse prend la pièce en question : sinon, on se tait.
 */
export type CauseKind = 'ignoredThreat' | 'movedIntoCapture' | 'removedDefender' | 'openedLine'

export interface ErrorCause {
  kind: CauseKind
  /** Case de la pièce perdue. */
  square: Square
  text: string
}

const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 }

export function findErrorCause(
  lang: Lang,
  fen: string,
  played: { san: string; from: string; to: string; piece: string; captured?: string },
  reply: LineOutcome,
  me: 'w' | 'b',
): ErrorCause | null {
  const capture = reply.moves[0]
  if (!capture?.captured || capture.color === me) return null
  // Bilan depuis ma position avant le coup : ce que j'ai pris en jouant compte.
  if (reply.gain + (played.captured ? VALUE[played.captured] : 0) > -1) return null

  let before: Chess
  let after: Chess
  try {
    before = new Chess(fen)
    after = new Chess(fen)
    after.move(played.san)
  } catch {
    return null
  }
  const foe = capture.color
  const victim = capture.captured
  const square = capture.to as Square
  const fr = lang === 'fr'
  const mine = myPiece(lang, victim)
  const taker = aPiece(lang, capture.piece)
  const pronoun = agree(victim, 'le', 'la')

  if (square === played.to) {
    // Un simple échange n'est pas une pièce « posée en prise ».
    if (played.captured && VALUE[played.captured] >= VALUE[played.piece]) return null
    return {
      kind: 'movedIntoCapture',
      square,
      text: fr
        ? `La cause : en ${square}, ${mine} peut être ${agree(victim, 'pris', 'prise')} par ${taker} adverse.`
        : `The cause: on ${square}, ${mine} can be taken by ${taker}.`,
    }
  }

  const piece = before.get(square)
  if (!piece || piece.color !== me || piece.type !== victim) return null
  const attackedBefore = before.attackers(square, foe).includes(capture.from as Square)
  const defendedByMoved = before.attackers(square, me).includes(played.from as Square)
    && !after.attackers(square, me).includes(played.to as Square)

  if (defendedByMoved) {
    const mover = myPiece(lang, played.piece)
    return {
      kind: 'removedDefender',
      square,
      text: fr
        ? `La cause : ${mover} quitte la défense de ${mine} en ${square}.`
        : `The cause: ${mover} stops defending ${mine} on ${square}.`,
    }
  }
  if (attackedBefore) {
    // « Menace ignorée » : la prise gagnait déjà avant mon coup.
    const threatened = VALUE[victim] > VALUE[capture.piece] || before.attackers(square, me).length === 0
    if (!threatened) return null
    return {
      kind: 'ignoredThreat',
      square,
      text: fr
        ? `La cause : ${mine} en ${square} était déjà ${agree(victim, 'menacé', 'menacée')} par ${taker}, et ton coup ne ${pronoun} met pas à l’abri.`
        : `The cause: ${mine} on ${square} was already threatened by ${taker}, and your move does not deal with it.`,
    }
  }
  if (after.attackers(square, foe).includes(capture.from as Square)) {
    return {
      kind: 'openedLine',
      square,
      text: fr
        ? `La cause : en quittant ${played.from}, tu ouvres la ligne entre ${taker} adverse et ${mine} en ${square}.`
        : `The cause: leaving ${played.from} opens the line from ${taker} to ${mine} on ${square}.`,
    }
  }
  return null
}
