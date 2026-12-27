import { Chess } from 'chess.js'
import { classifyDrop, type ErrorCategory } from '../chess/parse'
import { winPercent } from './metrics'

export interface MoveReview {
  ply: number
  color: 'white' | 'black'
  san: string
  fen: string
  beforeCp: number
  afterCp: number
  lossCp: number
  dropWinPct: number
  category: ErrorCategory | null
  playedUci?: string
  bestUci?: string
  bestSan?: string
  bestPv?: string[]
  bestMate: number | null
  afterMate: number | null
  beforeDepth?: number
  afterDepth?: number
}

/** Classe les erreurs selon la perte de chances de gain, pas selon les centipions bruts.
 * Les scores de mat sont volontairement saturés en centipions : leur écart n'est pas une
 * mesure comparable à une perte matérielle ou positionnelle classique.
 */
export function rankMoveErrors<T extends { ply: number; lossCp: number }>(
  errors: T[],
  allCp: number[],
  playerColor: 'white' | 'black',
  limit = 3,
): T[] {
  const sign = playerColor === 'white' ? 1 : -1
  const loss = (error: T) => {
    const before = allCp[error.ply]
    const after = allCp[error.ply + 1]
    if (Number.isFinite(before) && Number.isFinite(after)) {
      return Math.max(0, winPercent(before * sign) - winPercent(after * sign))
    }
    // Compatibilité avec les anciennes parties qui n'ont pas la courbe complète.
    return error.lossCp
  }
  return errors.slice().sort((a, b) => loss(b) - loss(a)).slice(0, Math.max(0, limit))
}

export interface MovePositionAnalysis {
  cp: number // évaluation absolue, du point de vue des Blancs
  turn: 'w' | 'b'
  best?: string
  pv?: string[]
  mate: number | null // score Stockfish du point de vue du camp au trait
  depth?: number // profondeur réellement atteinte par Stockfish
}

/** Construit une fiche fiable pour chaque demi-coup, quel que soit le camp du joueur. */
export function buildMoveReviews(
  sans: string[],
  fens: string[],
  positions: MovePositionAnalysis[],
  maxPvPlies = 10,
): MoveReview[] {
  if (fens.length !== sans.length + 1 || positions.length !== fens.length) {
    throw new Error('inconsistent game analysis')
  }

  return sans.map((san, ply) => {
    const before = positions[ply]
    const after = positions[ply + 1]
    const color = before.turn === 'w' ? 'white' : 'black'
    const sign = color === 'white' ? 1 : -1
    const beforeMine = before.cp * sign
    const afterMine = after.cp * sign
    const dropWinPct = Math.max(0, winPercent(beforeMine) - winPercent(afterMine))
    const lossCp = beforeMine - afterMine
    const bestUci = before.best
    let bestSan: string | undefined
    let playedUci: string | undefined

    try {
      const chess = new Chess(fens[ply])
      const played = chess.move(san)
      if (played) playedUci = played.from + played.to + (played.promotion ?? '')
    } catch {
      // PGN parser already validates moves; keep the review partial if SAN conversion fails.
    }
    if (bestUci) {
      try {
        const chess = new Chess(fens[ply])
        const best = chess.move({
          from: bestUci.slice(0, 2),
          to: bestUci.slice(2, 4),
          promotion: bestUci[4] || undefined,
        })
        bestSan = best?.san
      } catch {
        // Never expose an invalid engine move as a recommendation.
      }
    }

    return {
      ply,
      color,
      san,
      fen: fens[ply],
      beforeCp: before.cp,
      afterCp: after.cp,
      lossCp: Math.round(lossCp),
      dropWinPct,
      category: classifyDrop(dropWinPct),
      playedUci,
      bestUci: bestSan ? bestUci : undefined,
      bestSan,
      bestPv: bestSan ? before.pv?.slice(0, maxPvPlies) : undefined,
      bestMate: before.mate,
      afterMate: after.mate === null ? null : -after.mate,
      beforeDepth: before.depth,
      afterDepth: after.depth,
    }
  })
}

/** Convertit une variante principale UCI en SAN, sans exposer de coups illégaux. */
export function principalVariationSan(fen: string, pv?: string[], maxPlies = 6): string[] {
  if (!pv?.length || maxPlies <= 0) return []
  try {
    const chess = new Chess(fen)
    const sans: string[] = []
    for (const uci of pv.slice(0, maxPlies)) {
      if (!uci || uci.length < 4) break
      try {
        const move = chess.move({
          from: uci.slice(0, 2),
          to: uci.slice(2, 4),
          promotion: uci[4] || undefined,
        })
        if (!move) break
        sans.push(move.san)
      } catch {
        break
      }
    }
    return sans
  } catch {
    return []
  }
}


export interface EvaluationSwing {
  ply: number
  beforeWinPct: number
  afterWinPct: number
  changeWinPct: number
  direction: 'positive' | 'negative'
}

/**
 * Repère les bascules de chances de gain sur chaque demi-coup.
 * Les évaluations sont converties du point de vue du joueur suivi ; aucun motif
 * positionnel n'est inféré à partir d'une simple variation du score.
 */
export function findEvaluationSwings(
  allCp: number[],
  playerColor: 'white' | 'black',
  minChangeWinPct = 12,
  limit = 8,
): EvaluationSwing[] {
  if (!Number.isFinite(minChangeWinPct) || minChangeWinPct < 0 || limit <= 0) return []
  const sign = playerColor === 'white' ? 1 : -1
  const candidates: EvaluationSwing[] = []
  for (let ply = 0; ply + 1 < allCp.length; ply += 1) {
    const beforeCp = allCp[ply]
    const afterCp = allCp[ply + 1]
    if (!Number.isFinite(beforeCp) || !Number.isFinite(afterCp)) continue
    const beforeWinPct = winPercent(beforeCp * sign)
    const afterWinPct = winPercent(afterCp * sign)
    const changeWinPct = Math.round((afterWinPct - beforeWinPct) * 10) / 10
    if (Math.abs(changeWinPct) < minChangeWinPct) continue
    candidates.push({
      ply,
      beforeWinPct,
      afterWinPct,
      changeWinPct,
      direction: changeWinPct > 0 ? 'positive' : 'negative',
    })
  }
  return candidates
    .sort((a, b) => Math.abs(b.changeWinPct) - Math.abs(a.changeWinPct) || a.ply - b.ply)
    .slice(0, Math.floor(limit))
    .sort((a, b) => a.ply - b.ply)
}
