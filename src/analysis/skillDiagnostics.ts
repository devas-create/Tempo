import { Chess } from 'chess.js'
import type { AnalyzedGame, MoveRecord } from '../data/games'
import {
  detectDoubleCheckAfterMove,
  detectForkAfterMove,
  detectNewlyHangingPiecesAfterMove,
} from './tacticalThemes'
import { detectPinsAfterMove } from './tacticalPins'
import {
  detectDiscoveredAttackAfterMove,
  detectMateAfterMove,
  detectPromotionAfterMove,
  detectSkewerAfterMove,
} from './tacticalPatterns'
import { winPercent } from './winPercent'

export type DiagnosticThemeId =
  | 'fork'
  | 'double-check'
  | 'hanging-piece'
  | 'pin'
  | 'mate'
  | 'promotion'
  | 'discovered-attack'
  | 'skewer'
export type DiagnosticEvidence = 'insufficient' | 'isolated' | 'recurring'

export const DIAGNOSTIC_THEME_IDS: DiagnosticThemeId[] = [
  'fork',
  'double-check',
  'hanging-piece',
  'pin',
  'mate',
  'promotion',
  'discovered-attack',
  'skewer',
]

/**
 * Une occasion n'est « manquée » que si la ignorer a vraiment coûté : au moins 10 points de chances
 * de gain (le seuil d'une imprécision). Sinon le coup joué était à peu près aussi bon, ce n'est pas une faiblesse.
 */
export const MISSED_MIN_DROP_WP = 10

export interface SkillDiagnostic {
  themeId: DiagnosticThemeId
  found: number
  missed: number
  opportunities: number
  gamesObserved: number
  gamesWithMisses: number
  missedRate: number | null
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
 * Pour chaque coup, on compare le meilleur coup de Stockfish et le coup joué :
 * « trouvé » = le coup joué crée le motif ; « manqué » = seul le meilleur coup le crée,
 * sa PV Stockfish est présente et entièrement légale, ET l'ignorer a coûté au moins
 * MISSED_MIN_DROP_WP points de chances de gain. Une faiblesse n'est dite récurrente
 * qu'après au moins trois occasions manquées réparties sur trois parties distinctes.
 * La PV valide la ligne calculée, pas la certitude d'un gain matériel ou forcé.
 */
export function detectSkillDiagnostics(games: AnalyzedGame[]): SkillDiagnostic[] {
  const counts = new Map<DiagnosticThemeId, Counts>(
    DIAGNOSTIC_THEME_IDS.map((id) => [id, { found: 0, missed: 0, games: new Set(), missedGames: new Set() }]),
  )

  for (const game of games) {
    const perTheme = diagnoseGame(game)
    for (const id of DIAGNOSTIC_THEME_IDS) {
      const { found, missed } = perTheme[id]
      const item = counts.get(id)!
      // Le détecteur « pièce en prise » est uniquement géométrique :
      // il ne vérifie ni les échanges ni les coups intermédiaires. On le retire
      // des statistiques jusqu'à disposer d'une validation par variante Stockfish.
      if (id === 'hanging-piece') continue
      item.found += found
      item.missed += missed
      if (found + missed > 0) item.games.add(game.id)
      if (missed > 0) item.missedGames.add(game.id)
    }
  }

  return DIAGNOSTIC_THEME_IDS.map((themeId) => {
    const item = counts.get(themeId)!
    const opportunities = item.found + item.missed
    const missedRate = opportunities > 0 ? item.missed / opportunities : null
    // Une récurrence exige plusieurs parties distinctes et une part notable
    // des occasions détectées, pas seulement un nombre brut de coups.
    const evidence: DiagnosticEvidence = item.missed >= 3 && item.missedGames.size >= 3 && missedRate !== null && missedRate >= 0.25
      ? 'recurring'
      : item.missed > 0
        ? 'isolated'
        : 'insufficient'
    return {
      themeId,
      found: item.found,
      missed: item.missed,
      opportunities,
      gamesObserved: item.games.size,
      gamesWithMisses: item.missedGames.size,
      missedRate,
      evidence,
    }
  })
}

type GameCounts = Record<DiagnosticThemeId, { found: number; missed: number }>

// Le calcul d'une partie ne change pas tant que la partie ne change pas : on le garde pour les autres écrans.
// (WeakMap : l'entrée disparaît avec la partie, rien à nettoyer.)
const gameCache = new WeakMap<AnalyzedGame, GameCounts>()

function diagnoseGame(game: AnalyzedGame): GameCounts {
  const cached = gameCache.get(game)
  if (cached) return cached

  const result = Object.fromEntries(
    DIAGNOSTIC_THEME_IDS.map((id) => [id, { found: 0, missed: 0 }]),
  ) as GameCounts

  for (const move of game.moves ?? []) {
    if (!move.fen || !move.bestUci) continue
    const playedUci = move.playedUci ?? sanToUci(move)
    if (!playedUci) continue

    const played = themesCreatedBy(move.fen, playedUci)
    const best = themesCreatedBy(move.fen, move.bestUci)
    const costly = dropWp(move, game.color) >= MISSED_MIN_DROP_WP
    // Les anciennes analyses n'ont pas de PV : elles peuvent compter les motifs joués,
    // mais pas les occasions manquées, pour lesquelles le coup proposé doit être vérifié.
    const bestLineVerified = isValidPrincipalVariation(move.fen, move.bestUci, move.bestPv)

    for (const id of DIAGNOSTIC_THEME_IDS) {
      if (id === 'hanging-piece') continue
      if (played.has(id)) result[id].found += 1
      else if (best.has(id) && costly && bestLineVerified) result[id].missed += 1
    }

    // Le signal géométrique « pièce en prise » est volontairement non comptabilisé.
    // Une pièce attaquée sans défense n'est pas nécessairement gagnable.
  }

  gameCache.set(game, result)
  return result
}

/** Motifs que crée un coup (les détecteurs partagent la même position, calculée une seule fois). */
function themesCreatedBy(fen: string, uci: string): Set<DiagnosticThemeId> {
  const themes = new Set<DiagnosticThemeId>()
  if (detectForkAfterMove(fen, uci)) themes.add('fork')
  if (detectDoubleCheckAfterMove(fen, uci)) themes.add('double-check')
  if (createsPin(fen, uci)) themes.add('pin')
  if (detectMateAfterMove(fen, uci)) themes.add('mate')
  if (detectPromotionAfterMove(fen, uci)) themes.add('promotion')
  if (detectDiscoveredAttackAfterMove(fen, uci)) themes.add('discovered-attack')
  if (detectSkewerAfterMove(fen, uci)) themes.add('skewer')
  if (detectNewlyHangingPiecesAfterMove(fen, uci)) themes.add('hanging-piece')
  return themes
}

/** Points de chances de gain perdus par le coup joué, du point de vue du joueur. */
function dropWp(move: MoveRecord, color: 'white' | 'black'): number {
  const mine = (cp: number) => (color === 'white' ? cp : -cp)
  return Math.max(0, winPercent(mine(move.beforeCp)) - winPercent(mine(move.afterCp)))
}

/** Le coup crée un clouage avec la pièce jouée (et non un clouage déjà présent avant le coup). */
function createsPin(fen: string, uci: string): boolean {
  const to = uci.slice(2, 4)
  return detectPinsAfterMove(fen, uci).some((pin) => pin.pinner === to)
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

/**
 * Vérifie que la PV enregistrée commence par le meilleur coup annoncé et que chaque
 * demi-coup peut être rejoué légalement depuis la position. Cela écarte les lignes
 * absentes, tronquées de façon incohérente ou associées à un autre coup.
 */
function isValidPrincipalVariation(fen: string, bestUci: string, pv?: string[]): boolean {
  if (!pv?.length || pv[0] !== bestUci) return false
  try {
    const position = new Chess(fen)
    for (const uci of pv) {
      if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) return false
      const move = position.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci[4],
      })
      if (!move) return false
    }
    return true
  } catch {
    return false
  }
}
