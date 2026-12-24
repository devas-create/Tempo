import type { AnalyzedGame } from '../data/games'

export type PlayerStyleId = 'aggressive' | 'tactical' | 'positional' | 'defensive' | 'solid'

export interface PlayerStyle {
  id: PlayerStyleId
  /** Score descriptif 0–100, ou null si les données nécessaires manquent. */
  score: number | null
}

export interface PlayerStyleProfile {
  styles: PlayerStyle[]
  /** Style dominant, ou null tant que l'échantillon est trop petit ou trop plat. */
  dominant: PlayerStyleId | null
  secondary: PlayerStyleId | null
  games: number
  /** Moins de cinq parties exploitables : le profil reste volontairement muet. */
  sufficient: boolean
}

export const PLAYER_STYLES: PlayerStyleId[] = ['aggressive', 'tactical', 'positional', 'defensive', 'solid']

/** Ancres des mesures : (valeur, score 0–100). Interpolation linéaire entre les deux, bornée au-delà. */
type Anchor = [low: number, high: number]

const CHECK_RATE: Anchor = [0.04, 0.12]
const CAPTURE_RATE: Anchor = [0.18, 0.34]
const SHARPNESS: Anchor = [25, 90]
const LONG_SHARE: Anchor = [0.1, 0.5]
const COMEBACK_SHARE: Anchor = [0, 0.4]
const OWN_DROP: Anchor = [30, 8]

function anchored(value: number, [low, high]: Anchor): number {
  if (low === high) return 50
  const pct = ((value - low) / (high - low)) * 100
  return Math.min(100, Math.max(0, pct))
}

function blend(weights: Array<[number | null, number]>): number | null {
  let sum = 0
  let total = 0
  for (const [score, weight] of weights) {
    if (score === null || !Number.isFinite(score)) continue
    sum += score * weight
    total += weight
  }
  return total > 0 ? Math.round(sum / total) : null
}

interface StyleFeatures {
  checkRate: number | null
  captureRate: number | null
  sharpness: number | null
  longShare: number | null
  comebackShare: number | null
  ownDrop: number | null
}

function extractFeatures(games: AnalyzedGame[]): StyleFeatures {
  let ratedGames = 0
  let checkSum = 0
  let captureSum = 0
  let dropSum = 0
  let sharpSum = 0
  let sharpGames = 0
  let longGames = 0
  let longTotal = 0
  let comebacks = 0
  let comebackTotal = 0

  for (const game of games) {
    const own = (game.moves ?? []).filter((move) => typeof move.san === 'string')
    if (own.length > 0) {
      // Chaque partie pèse autant qu'une autre : on moyenne des taux par partie,
      // pas des coups cumulés (les parties longues ne doivent pas écraser les courtes).
      checkSum += own.filter((move) => move.san.includes('+')).length / own.length
      captureSum += own.filter((move) => move.san.includes('x')).length / own.length
      ratedGames += 1
      const ownDrops = (game.allMoves ?? [])
        .filter((ply) => ply.color === game.color)
        .map((ply) => ply.dropWinPct)
      if (ownDrops.length > 0) dropSum += ownDrops.reduce((sum, drop) => sum + drop, 0) / ownDrops.length
    }

    const curve = game.allCp ?? []
    if (curve.length > 2 && (game.allSans?.length ?? 0) === curve.length - 1) {
      const sign = game.color === 'white' ? 1 : -1
      let sum = 0
      for (let i = 0; i < curve.length - 1; i += 1) sum += Math.abs(curve[i + 1] - curve[i])
      sharpSum += sum / (curve.length - 1)
      sharpGames += 1
      longTotal += 1
      if (curve.length - 1 >= 60) longGames += 1
      let worst = 0
      for (const cp of curve) worst = Math.min(worst, cp * sign)
      comebackTotal += 1
      if (worst <= -150 && game.result !== 'loss') comebacks += 1
    }
  }

  return {
    checkRate: ratedGames > 0 ? checkSum / ratedGames : null,
    captureRate: ratedGames > 0 ? captureSum / ratedGames : null,
    sharpness: sharpGames > 0 ? sharpSum / sharpGames : null,
    longShare: longTotal > 0 ? longGames / longTotal : null,
    comebackShare: comebackTotal > 0 ? comebacks / comebackTotal : null,
    ownDrop: ratedGames > 0 ? dropSum / ratedGames : null,
  }
}

/**
 * Profil de style du joueur, à partir de mesures descriptives de ses parties :
 * fréquence des échecs et des prises, volatilité du duel (variation moyenne de
 * l'évaluation entre deux demi-coups), part de parties longues, remontées après
 * une position perdue, et légèreté des erreurs propres. Chaque style agrège ces
 * mesures avec des poids fixes ; le score reste descriptif, pas un classement.
 */
export function detectPlayerStyle(games: AnalyzedGame[]): PlayerStyleProfile {
  const usable = games.filter((game) => (game.moves?.length ?? 0) > 0)
  const sufficient = usable.length >= 5
  const f = extractFeatures(usable)

  const checkScore = f.checkRate === null ? null : anchored(f.checkRate, CHECK_RATE)
  const captureScore = f.captureRate === null ? null : anchored(f.captureRate, CAPTURE_RATE)
  const sharpScore = f.sharpness === null ? null : anchored(f.sharpness, SHARPNESS)
  const longScore = f.longShare === null ? null : anchored(f.longShare, LONG_SHARE)
  const comebackScore = f.comebackShare === null ? null : anchored(f.comebackShare, COMEBACK_SHARE)
  const tidyScore = f.ownDrop === null ? null : anchored(f.ownDrop, OWN_DROP)

  const scored: Array<{ id: PlayerStyleId; score: number | null; weights: number }> = [
    { id: 'aggressive', score: blend([[checkScore, 0.55], [captureScore, 0.45]]), weights: 2 },
    { id: 'tactical', score: blend([[sharpScore, 0.65], [captureScore, 0.35]]), weights: 2 },
    { id: 'positional', score: blend([[longScore, 0.5], [sharpScore === null ? null : 100 - sharpScore, 0.5]]), weights: 2 },
    { id: 'defensive', score: blend([[comebackScore, 0.55], [checkScore === null ? null : 100 - checkScore, 0.45]]), weights: 2 },
    { id: 'solid', score: blend([[tidyScore, 0.5], [sharpScore === null ? null : 100 - sharpScore, 0.3], [checkScore === null ? null : 100 - checkScore, 0.2]]), weights: 3 },
  ]

  let dominant: PlayerStyleId | null = null
  let secondary: PlayerStyleId | null = null
  if (sufficient) {
    const ranked = scored
      .filter((item): item is { id: PlayerStyleId; score: number; weights: number } => item.score !== null)
      .sort((a, b) => b.score - a.score || a.weights - b.weights)
    const values = ranked.map((item) => item.score)
    // Un profil où tous les styles se tiennent dans un mouchoir est équilibré :
    // aucun style dominant n'est annoncé.
    const flat = values.length > 0 && values[0] - values[values.length - 1] < 15
    if (!flat && ranked.length >= 2 && ranked[0].score >= 55) {
      dominant = ranked[0].id
      secondary = ranked[1].id
    }
  }

  return {
    styles: scored.map(({ id, score }) => ({ id, score })),
    dominant,
    secondary,
    games: usable.length,
    sufficient,
  }
}
