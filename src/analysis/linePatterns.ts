import { Chess, type Move } from 'chess.js'
import type { MoveRecord } from '../data/games'
import { value } from './tacticalPatterns'

/**
 * Motifs qui se lisent dans la LIGNE de Stockfish (et non dans la seule géométrie du coup) :
 * mats forcés en plusieurs coups, sacrifices. Ils ne sont disponibles que pour les parties analysées
 * avec la ligne complète (champ `bestMate` renseigné) ; les anciennes parties n'en ont pas.
 */

export function hasLineData(move: MoveRecord): boolean {
  return move.bestMate !== undefined
}

export interface MateOpportunity {
  /** Mat forcé en N coups que Stockfish voyait avant le coup. */
  inMoves: number
  /** Le coup joué donne mat ou garde un mat forcé. */
  kept: boolean
}

/** Un mat forcé était-il disponible, et le joueur l'a-t-il gardé ? null si aucun mat n'était disponible. */
export function mateOpportunity(move: MoveRecord): MateOpportunity | null {
  if (move.bestMate == null || move.bestMate <= 0) return null
  const after = move.afterMate
  return { inMoves: move.bestMate, kept: after != null && after >= 0 }
}

function material(chess: Chess, color: 'w' | 'b'): number {
  let total = 0
  for (const row of chess.board()) {
    for (const piece of row) {
      if (piece && piece.color === color && piece.type !== 'k') total += value(piece.type)
    }
  }
  return total
}

function playOn(chess: Chess, uci: string): Move | null {
  try {
    return chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
  } catch {
    return null
  }
}

export interface SacrificeCandidate {
  /** Matériel investi (en points : pion 1, pièce mineure 3, tour 5, dame 9). */
  invested: number
  /** Case où la pièce offerte est prise. */
  square: string
}

/**
 * Sacrifice : dans la ligne de Stockfish, la pièce qu'on vient de jouer est prise par l'adversaire,
 * le joueur se retrouve en moins d'au moins 2 points de matériel, et ne récupère pas ce matériel
 * dans les coups suivants (sauf s'il termine par un mat). Un simple échange (on prend, on est repris,
 * on reprend) n'est donc pas un sacrifice.
 */
export function detectSacrificeInLine(fen: string, pv: string[] | undefined): SacrificeCandidate | null {
  if (!pv || pv.length < 3) return null
  try {
    const chess = new Chess(fen)
    const me = chess.turn()
    const enemy = me === 'w' ? 'b' : 'w'
    const balance = () => material(chess, me) - material(chess, enemy)
    const start = balance()

    const mine = playOn(chess, pv[0])
    const reply = playOn(chess, pv[1])
    if (!mine || !reply || !reply.captured || reply.to !== mine.to) return null
    const invested = start - balance()
    if (invested < 2) return null

    // Que se passe-t-il ensuite ? Si on reprend tout de suite le matériel, c'était un échange.
    for (let i = 2; i < Math.min(pv.length, 4); i++) {
      if (!playOn(chess, pv[i])) return null
    }
    const stillDown = start - balance() >= 2
    if (!stillDown && !chess.isCheckmate()) return null
    return { invested, square: mine.to }
  } catch {
    return null
  }
}
