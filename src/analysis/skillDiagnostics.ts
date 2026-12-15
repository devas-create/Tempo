import { Chess } from 'chess.js'
import type { AnalyzedGame, MoveRecord } from '../data/games'
import {
  detectDoubleCheckAfterMove,
  detectForkAfterMove,
  detectNewlyHangingPiecesAfterMove,
} from './tacticalThemes'
import { detectPinsAfterMove } from './tacticalPins'

export type DiagnosticThemeId = 'fork' | 'double-check' | 'hanging-piece' | 'pin'
export type DiagnosticEvidence = 'insufficient' | 'isolated' | 'recurring'

export interface SkillDiagnostic {
  themeId: DiagnosticThemeId
  found: number
  missed: number
  opportunities: number
  gamesObserved: number
  gamesWithMisses: number
  evidence: DiagnosticEvidence
}

interface Counts {
  found: number
  missed: number
  games: Set<string>
  missedGames: Set<string>
}

/**
 * Résume les motifs tactiques observables dans les parties importées.
 * Une faiblesse n'est dite récurrente qu'après au moins trois occasions
 * manquées réparties sur deux parties distinctes. Les motifs restent des
 * heuristiques géométriques, pas une preuve de gain forcé.
 */
export function detectSkillDiagnostics(games: AnalyzedGame[]): SkillDiagnostic[] {
  const ids: DiagnosticThemeId[] = ['fork', 'double-check', 'hanging-piece', 'pin']
  const counts = new Map<DiagnosticThemeId, Counts>(
    ids.map((id) => [id, { found: 0, missed: 0, games: new Set(), missedGames: new Set() }]),
  )

  const record = (id: DiagnosticThemeId, gameId: string, status: 'found' | 'missed') => {
    const item = counts.get(id)!
    item[status] += 1
    item.games.add(gameId)
    if (status === 'missed') item.missedGames.add(gameId)
  }

  for (const game of games) {
    for (const move of game.moves ?? []) {
      if (!move.fen || !move.bestUci) continue
      const playedUci = move.playedUci ?? sanToUci(move)
      if (!playedUci) continue

      const bestFork = detectForkAfterMove(move.fen, move.bestUci)
      const playedFork = detectForkAfterMove(move.fen, playedUci)
      if (playedFork) record('fork', game.id, 'found')
      else if (bestFork) record('fork', game.id, 'missed')

      const bestDouble = detectDoubleCheckAfterMove(move.fen, move.bestUci)
      const playedDouble = detectDoubleCheckAfterMove(move.fen, playedUci)
      if (playedDouble) record('double-check', game.id, 'found')
      else if (bestDouble) record('double-check', game.id, 'missed')

      const bestHanging = detectNewlyHangingPiecesAfterMove(move.fen, move.bestUci)
      const playedHanging = detectNewlyHangingPiecesAfterMove(move.fen, playedUci)
      if (playedHanging && !bestHanging) record('hanging-piece', game.id, 'missed')
      else if (bestHanging && !playedHanging) record('hanging-piece', game.id, 'found')

      const bestPins = detectPinsAfterMove(move.fen, move.bestUci)
      const playedPins = detectPinsAfterMove(move.fen, playedUci)
      if (bestPins.length > 0 && playedPins.length === 0) record('pin', game.id, 'missed')
      else if (playedPins.length > 0 && bestPins.length === 0) record('pin', game.id, 'found')
    }
  }

  return ids.map((themeId) => {
    const item = counts.get(themeId)!
    const evidence: DiagnosticEvidence = item.missed >= 3 && item.missedGames.size >= 2
      ? 'recurring'
      : item.missed > 0
        ? 'isolated'
        : 'insufficient'
    return {
      themeId,
      found: item.found,
      missed: item.missed,
      opportunities: item.found + item.missed,
      gamesObserved: item.games.size,
      gamesWithMisses: item.missedGames.size,
      evidence,
    }
  })
}

function sanToUci(move: MoveRecord): string | undefined {
  if (!move.fen) return undefined
  try {
    const result = new Chess(move.fen).move(move.san)
    return result ? result.from + result.to + (result.promotion ?? '') : undefined
  } catch {
    return undefined
  }
}
