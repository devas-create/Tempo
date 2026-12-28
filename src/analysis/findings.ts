import type { InstantStats, Row } from './instantStats'
import type { DeepStats } from './deepStats'
import type { TimeStats } from './timeStats'

/**
 * Ce qu'il faut retenir des chiffres. Un constat n'apparaît que si l'échantillon suffit et
 * si l'écart dépasse nettement ce que le hasard produirait.
 */
export type Finding =
  | { kind: 'segment'; tone: 'weak' | 'strong'; segment: string; key: string; games: number; score: number; reference: number; gap: number }
  | { kind: 'flag'; losses: number; timeouts: number }
  | { kind: 'conversion'; winning: number; converted: number }
  | { kind: 'pressure'; moves: number; rate: number; reference: number }

export const MIN_SEGMENT_GAMES = 30
/**
 * En écarts-types. Élevé, car on examine beaucoup de découpages à la fois. À 2,5, les constats
 * d'un lot de parties ne se retrouvaient sur le lot suivant qu'une fois sur deux, comme au
 * hasard (mesuré sur 9 400 parties de deux joueurs). À 3, ils deviennent cinq fois plus rares.
 */
export const MIN_Z = 3
export const MAX_FINDINGS = 6

/**
 * Compare le score moins attendu uniquement sur les parties où les deux classements
 * sont connus. Les scores réel et attendu utilisent ainsi exactement le même échantillon.
 * La variance d'un résultat est majorée par 0,25.
 */
function segmentFinding(total: Row, segment: string, item: Row): (Extract<Finding, { kind: 'segment' }> & { z: number }) | null {
  const rest = total.expectedGames - item.expectedGames
  if (
    item.expectedGames < MIN_SEGMENT_GAMES
    || rest < MIN_SEGMENT_GAMES
    || item.expected === null
    || item.ratedScore === null
    || total.expected === null
    || total.ratedScore === null
  ) return null
  const own = item.ratedScore - item.expected
  const others = ((total.ratedScore - total.expected) * total.expectedGames - own * item.expectedGames) / rest
  const gap = own - others
  const z = gap / Math.sqrt(0.25 / item.expectedGames + 0.25 / rest)
  if (Math.abs(z) < MIN_Z) return null
  return {
    kind: 'segment', tone: gap < 0 ? 'weak' : 'strong', segment, key: item.key,
    games: item.expectedGames, score: item.ratedScore, reference: Math.min(1, Math.max(0, item.expected + others)), gap, z,
  }
}

export function buildFindings(stats: InstantStats, deep: DeepStats | null, time: TimeStats | null): Finding[] {
  // « Classement adverse » est absent : l'attendu calculé après la partie y est trop biaisé aux extrêmes.
  const segments: [string, Row[]][] = [
    ['color', stats.color],
    ['openingWhite', stats.openings.white],
    ['openingBlack', stats.openings.black],
    ['previous', stats.previous],
    ['hour', stats.hour],
    ['weekday', stats.weekday],
  ]
  const found: Finding[] = segments
    .flatMap(([segment, rows]) => rows.flatMap((item) => segmentFinding(stats.total, segment, item) ?? []))
    .sort((a, b) => Math.abs(b.z) - Math.abs(a.z))

  const habits: Finding[] = []
  const losses = stats.total.losses
  const timeouts = stats.endings.loss.find((item) => item.key === 'timeout')?.games ?? 0
  if (losses >= MIN_SEGMENT_GAMES && timeouts / losses >= 0.25) habits.push({ kind: 'flag', losses, timeouts })
  if (deep && deep.winning >= 10 && deep.converted / deep.winning < 0.7) {
    habits.push({ kind: 'conversion', winning: deep.winning, converted: deep.converted })
  }
  if (time && time.pressed.moves >= MIN_SEGMENT_GAMES && time.thought.moves >= MIN_SEGMENT_GAMES) {
    const rate = time.pressed.errors / time.pressed.moves
    const reference = time.thought.errors / time.thought.moves
    if (rate >= 0.05 && rate >= reference * 1.5) habits.push({ kind: 'pressure', moves: time.pressed.moves, rate, reference })
  }

  // Les faiblesses d'abord : c'est là qu'il y a quelque chose à travailler.
  const weak = found.filter((f) => f.kind === 'segment' && f.tone === 'weak')
  const strong = found.filter((f) => f.kind === 'segment' && f.tone === 'strong')
  return [...habits, ...weak, ...strong.slice(0, 2)].slice(0, MAX_FINDINGS)
}
