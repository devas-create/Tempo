import { isRefinedBothSides } from './analyze'
import { accuracyFromDrop, phaseOf, type DomainKey } from './metrics'
import { winPercent } from './winPercent'
import type { AnalyzedGame, AnalyzedPly } from '../data/games'

// Les mêmes mesures que les scores du Bilan, calculées pour toi et pour tes adversaires dans les
// mêmes parties. Un score seul ne dit rien (les finales sont mieux notées que les milieux de jeu
// chez tout le monde) : l'écart avec l'adversaire, lui, se lit.

export const COMPARED_DOMAINS = ['opening', 'middlegame', 'endgame', 'antiblunder', 'conversion', 'recovery'] as const
export type ComparedDomain = (typeof COMPARED_DOMAINS)[number]

export const MIN_COMPARE_GAMES = 10
export const MIN_COMPARE_MOVES = 40
/** Écart, en écarts-types, à partir duquel on annonce mieux ou moins bien. */
export const COMPARE_MIN_Z = 3
/** Et écart minimal, en points : sur des centaines de parties, un point d'écart peut être « sûr » sans rien changer. */
export const COMPARE_MIN_GAP = 2

export type ComparisonVerdict = 'better' | 'worse' | 'similar' | 'unknown'

export interface DomainComparison {
  key: ComparedDomain
  me: number | null
  opponent: number | null
  games: number
  myMoves: number
  opponentMoves: number
  z: number
  verdict: ComparisonVerdict
}

/** Valeur (0 à 100) de chaque coup d'un camp, pour chaque domaine où il compte. */
export function sideValues(game: AnalyzedGame, color: 'white' | 'black'): Record<ComparedDomain, number[]> {
  const out: Record<ComparedDomain, number[]> = {
    opening: [], middlegame: [], endgame: [], antiblunder: [], conversion: [], recovery: [],
  }
  const sign = color === 'white' ? 1 : -1
  let previousDrop: number | null = null
  for (const move of (game.allMoves ?? []).filter((item: AnalyzedPly) => item.color === color)) {
    if (!Number.isFinite(move.beforeCp) || !Number.isFinite(move.afterCp)) {
      previousDrop = null
      continue
    }
    const before = winPercent(move.beforeCp * sign)
    const drop = Math.max(0, before - winPercent(move.afterCp * sign))
    const accuracy = accuracyFromDrop(drop)
    out[phaseOf(move)].push(accuracy)
    // Même seuil de gaffe que les erreurs enregistrées (30 points de chances de gain).
    out.antiblunder.push(drop >= 30 ? 0 : 100)
    if (before >= 80) out.conversion.push(drop < 5 ? 100 : 0)
    if (previousDrop !== null && previousDrop >= 10) out.recovery.push(accuracy)
    previousDrop = drop
  }
  return out
}

export const total = (values: number[]) => values.reduce((a, b) => a + b, 0)

export function compareDomains(games: AnalyzedGame[]): { games: number; domains: DomainComparison[] } {
  const usable = games.filter(isRefinedBothSides)
  const sides = usable.map((game) => ({
    me: sideValues(game, game.color),
    them: sideValues(game, game.color === 'white' ? 'black' : 'white'),
  }))
  const domains = COMPARED_DOMAINS.map((key): DomainComparison => {
    const mine = sides.map((side) => side.me[key])
    const theirs = sides.map((side) => side.them[key])
    const myMoves = total(mine.map((v) => v.length))
    const opponentMoves = total(theirs.map((v) => v.length))
    const me = myMoves ? total(mine.map(total)) / myMoves : null
    const opponent = opponentMoves ? total(theirs.map(total)) / opponentMoves : null
    const withData = sides.filter((_, i) => mine[i].length + theirs[i].length > 0).length
    const base = { key, me: me === null ? null : Math.round(me), opponent: opponent === null ? null : Math.round(opponent), games: withData, myMoves, opponentMoves }
    if (me === null || opponent === null || withData < MIN_COMPARE_GAMES
      || myMoves < MIN_COMPARE_MOVES || opponentMoves < MIN_COMPARE_MOVES) {
      return { ...base, z: 0, verdict: 'unknown' }
    }
    // Les coups d'une même partie ne sont pas indépendants : l'incertitude se calcule partie par partie.
    const influences = sides.map((_, i) =>
      (total(mine[i]) - me * mine[i].length) / myMoves - (total(theirs[i]) - opponent * theirs[i].length) / opponentMoves)
    const variance = (sides.length / (sides.length - 1)) * total(influences.map((v) => v * v))
    const z = variance > 0 ? (me - opponent) / Math.sqrt(variance) : 0
    const clear = Math.abs(z) >= COMPARE_MIN_Z && Math.abs(me - opponent) >= COMPARE_MIN_GAP
    return { ...base, z, verdict: !clear ? 'similar' : z > 0 ? 'better' : 'worse' }
  })
  return { games: usable.length, domains }
}

export function comparisonFor(domains: DomainComparison[], key: DomainKey): DomainComparison | undefined {
  return domains.find((item) => item.key === key)
}
