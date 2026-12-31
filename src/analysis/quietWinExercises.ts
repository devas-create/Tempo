import { Chess } from 'chess.js'
import type { AnalyzedGame, MoveRecord } from '../data/games'
import { isQuietWinningMove } from './corpusLab'

/**
 * La variante enregistrée commence par le meilleur coup annoncé et chaque
 * demi-coup peut être rejoué légalement depuis la position. Cela écarte les lignes
 * absentes, tronquées de façon incohérente ou associées à un autre coup.
 */
export function hasValidTrainingLine(move: MoveRecord): boolean {
  if (!move.fen || !move.bestUci || !move.bestPv || move.bestPv.length < 2 || move.bestPv[0] !== move.bestUci) return false
  try {
    const position = new Chess(move.fen)
    for (const uci of move.bestPv) {
      if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) return false
      if (!position.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })) return false
    }
    return true
  } catch {
    return false
  }
}

export interface QuietWinExercise {
  fen: string
  bestSan: string
  bestUci: string
  playedSan: string
  playedUci: string
  opponent: string
  sourceGameId?: string
  sourcePly?: number
  loss: number
}

/**
 * Exercices « coup silencieux gagnant » : la zone morte mesurée au labo maison. Le détecteur
 * géométrique ne voit qu'une fraction de ces coups (9/103 sur un corpus réel) ;
 * ici l'étiquette vient de la variante Stockfish : le meilleur coup est calme et
 * sa ligne gagne du matériel ou mate. L'exercice demande de le retrouver, donc
 * seules les positions où le meilleur coup n'a pas été joué sont retenues.
 */
export function buildQuietWinExercises(games: AnalyzedGame[]): QuietWinExercise[] {
  const out: QuietWinExercise[] = []
  for (const g of games) {
    for (const move of g.moves ?? []) {
      if (!move.fen || !move.bestUci || !move.bestPv) continue
      if (!hasValidTrainingLine(move)) continue
      if (!isQuietWinningMove(move.fen, move.bestUci, move.bestPv)) continue
      const playerBefore = g.color === 'white' ? move.beforeCp : -move.beforeCp
      const playerAfter = g.color === 'white' ? move.afterCp : -move.afterCp
      const realLoss = Math.max(0, playerBefore - playerAfter)
      let playedUci = move.playedUci
      if (!playedUci) {
        try {
          const played = new Chess(move.fen).move(move.san)
          if (played) playedUci = played.from + played.to + (played.promotion ?? '')
        } catch {
          // Les anciennes parties peuvent contenir une notation incomplète.
        }
      }
      if (!playedUci || playedUci === move.bestUci) continue
      try {
        const solution = new Chess(move.fen).move({
          from: move.bestUci.slice(0, 2),
          to: move.bestUci.slice(2, 4),
          promotion: move.bestUci[4],
        })
        if (!solution) continue
        out.push({
          fen: move.fen,
          bestSan: solution.san,
          bestUci: move.bestUci,
          playedSan: move.san,
          playedUci,
          opponent: g.opponent,
          sourceGameId: g.id,
          sourcePly: move.ply,
          loss: realLoss,
        })
      } catch {
        // Une position ou un coup ancien invalide ne doit pas bloquer les autres exercices.
      }
    }
  }
  return out
}
