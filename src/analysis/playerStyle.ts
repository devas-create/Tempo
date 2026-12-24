import { Chess, type Square } from 'chess.js'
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
  /** Style dominant calculé séparément par couleur, quand chaque côté a assez de parties. */
  byColor: { white: PlayerStyleId | null; black: PlayerStyleId | null }
  games: number
  /** Moins de cinq parties exploitables : le profil reste volontairement muet. */
  sufficient: boolean
  /** Mesures brutes agrégées, affichées pour la transparence du calcul. */
  features: StyleFeaturesSummary
}

export const PLAYER_STYLES: PlayerStyleId[] = ['aggressive', 'tactical', 'positional', 'defensive', 'solid']

/** Ancres des mesures : (valeur faible, valeur forte) → score 0–100, interpolation linéaire, bornée au-delà. */
type Anchor = [low: number, high: number]

const CHECK_RATE: Anchor = [0.03, 0.12]
const CAPTURE_RATE: Anchor = [0.16, 0.32]
const PRESSURE_RATE: Anchor = [0.06, 0.35]
const SWING: Anchor = [45, 140]
const QUIET_RATE: Anchor = [0.3, 0.6]
const DROP_WHEN_WORSE: Anchor = [28, 5]
const SAVED_RATE: Anchor = [0, 0.5]
const LONG_SHARE: Anchor = [0.1, 0.5]
const OWN_DROP: Anchor = [25, 5]
const BLUNDER_RATE: Anchor = [0.06, 0.004]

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

/** Le roi et les huit cases autour : la zone que l'agression vise. */
function kingZone(square: string): string[] {
  const file = square.charCodeAt(0)
  const rank = Number(square[1])
  const out: string[] = []
  for (let df = -1; df <= 1; df += 1) {
    for (let dr = -1; dr <= 1; dr += 1) {
      const f = String.fromCharCode(file + df)
      const r = rank + dr
      if (f >= 'a' && f <= 'h' && r >= 1 && r <= 8) out.push(`${f}${r}`)
    }
  }
  return out
}

/** Case du roi adverse, lue sur l'échiquier (chess.js n'expose pas de méthode king). */
function enemyKingSquare(board: Chess, me: 'w' | 'b'): string | undefined {
  for (const row of board.board()) {
    for (const cell of row) {
      if (cell && cell.type === 'k' && cell.color !== me) return cell.square
    }
  }
  return undefined
}

interface GameFeatures {
  checkRate: number | null
  captureRate: number | null
  pressureRate: number | null
  swing: number | null
  quietRate: number | null
  dropWhenWorse: number | null
  saved: boolean | null
  longGame: boolean | null
  ownDrop: number | null
  blunderRate: number | null
}

interface OwnPly {
  ply: number
  san: string
  drop?: number
}

/**
 * Mesures par partie, côté joueur uniquement : ce sont des décisions, pas de la
 * texture de partie. La pression sur le roi est lue sur la position réelle après
 * chaque coup (combien de cases autour du roi adverse sont attaquées) ; la
 * volatilité est celle des coups du joueur, pas de l'adversaire ; la défense est
 * la précision quand le joueur est dominé, plus les positions sauvées.
 */
function gameFeatures(game: AnalyzedGame): GameFeatures | null {
  const own: OwnPly[] = (game.allMoves ?? []).length > 0
    ? (game.allMoves ?? []).filter((ply) => ply.color === game.color).map((ply) => ({ ply: ply.ply, san: ply.san, drop: ply.dropWinPct }))
    : (game.moves ?? []).filter((move) => typeof move.san === 'string' && move.san.length > 1).map((move) => ({ ply: move.ply, san: move.san }))
  if (own.length === 0) return null

  const curve = game.allCp ?? []
  const fens = game.allFens ?? []
  const sign = game.color === 'white' ? 1 : -1
  const me: 'w' | 'b' = game.color === 'white' ? 'w' : 'b'

  let checks = 0
  let captures = 0
  let pressure = 0
  let pressureKnown = 0
  let quiet = 0
  let quietKnown = 0
  let swingSum = 0
  let swingCount = 0
  let dropSum = 0
  let dropCount = 0
  let worseDropSum = 0
  let worseDropCount = 0

  for (const ply of own) {
    const san = ply.san
    const isCheck = san.includes('+') || san.includes('#')
    const isCapture = san.includes('x')
    if (isCheck) checks += 1
    if (isCapture) captures += 1
    if (typeof ply.drop === 'number' && Number.isFinite(ply.drop)) {
      dropSum += ply.drop
      dropCount += 1
    }

    const before = curve[ply.ply]
    const after = curve[ply.ply + 1]
    if (Number.isFinite(before) && Number.isFinite(after)) {
      swingSum += Math.abs((after - before) * sign)
      swingCount += 1
      if (before * sign <= -100 && typeof ply.drop === 'number' && Number.isFinite(ply.drop)) {
        worseDropSum += ply.drop
        worseDropCount += 1
      }
    }

    const fen = fens[ply.ply]
    if (typeof fen === 'string' && fen.length > 0) {
      try {
        const board = new Chess(fen)
        const played = board.move(san)
        if (played) {
          pressureKnown += 1
          if (!isCheck && !isCapture && played.piece !== 'p' && played.piece !== 'k') {
            quiet += 1
          }
          quietKnown += 1
          const enemyKing = enemyKingSquare(board, me)
          if (enemyKing) {
            let attacked = 0
            for (const square of kingZone(enemyKing) as Square[]) {
              if (board.attackers(square, me).length > 0) attacked += 1
            }
            if (attacked >= 2) pressure += 1
          }
        }
      } catch {
        // Position ou coup illisible : la mesure reste partielle plutôt que fausse.
      }
    }
  }

  // Positions sauvées : des plages où le joueur était dominé (-150) puis revenu (-30).
  let dips = 0
  let savedDips = 0
  if (curve.length > 2 && (game.allSans?.length ?? 0) === curve.length - 1) {
    let inDip = false
    for (const cp of curve) {
      const mine = cp * sign
      if (!inDip && mine < -150) {
        inDip = true
        dips += 1
      }
      if (inDip && mine >= -30) {
        inDip = false
        savedDips += 1
      }
    }
  }

  const blunders = (game.errors ?? []).filter((error) => error.category === 'blunder').length

  return {
    checkRate: checks / own.length,
    captureRate: captures / own.length,
    pressureRate: pressureKnown > 0 ? pressure / pressureKnown : null,
    swing: swingCount > 0 ? swingSum / swingCount : null,
    quietRate: quietKnown > 0 ? quiet / quietKnown : null,
    dropWhenWorse: worseDropCount > 0 ? worseDropSum / worseDropCount : null,
    saved: dips > 0 ? savedDips > 0 : null,
    longGame: curve.length > 2 && (game.allSans?.length ?? 0) === curve.length - 1 ? curve.length - 1 >= 60 : null,
    ownDrop: dropCount > 0 ? dropSum / dropCount : null,
    blunderRate: blunders / own.length,
  }
}

function mean(values: Array<number | null | boolean>): number | null {
  const numeric = values.filter((value): value is number => typeof value === 'number' && Number.isFinite(value))
  return numeric.length > 0 ? numeric.reduce((sum, value) => sum + value, 0) / numeric.length : null
}

function meanOr(values: Array<boolean | null>): number | null {
  const known = values.filter((value): value is boolean => value === true || value === false)
  if (known.length === 0) return null
  return known.filter((value) => value).length / known.length
}

export interface StyleFeaturesSummary {
  checkRate: number | null
  captureRate: number | null
  pressureRate: number | null
  swing: number | null
  quietRate: number | null
  dropWhenWorse: number | null
  savedShare: number | null
  longShare: number | null
  ownDrop: number | null
  blunderRate: number | null
}

/** Agrège les mesures brutes d'un ensemble de parties (chaque partie pèse autant qu'une autre). */
export function styleFeatures(games: AnalyzedGame[]): StyleFeaturesSummary {
  const features = games.map((game) => gameFeatures(game)).filter((item): item is GameFeatures => item !== null)
  return {
    checkRate: mean(features.map((f) => f.checkRate)),
    captureRate: mean(features.map((f) => f.captureRate)),
    pressureRate: mean(features.map((f) => f.pressureRate)),
    swing: mean(features.map((f) => f.swing)),
    quietRate: mean(features.map((f) => f.quietRate)),
    dropWhenWorse: mean(features.map((f) => f.dropWhenWorse)),
    savedShare: meanOr(features.map((f) => f.saved)),
    longShare: meanOr(features.map((f) => f.longGame)),
    ownDrop: mean(features.map((f) => f.ownDrop)),
    blunderRate: mean(features.map((f) => f.blunderRate)),
  }
}

function styleScores(games: AnalyzedGame[]): Array<{ id: PlayerStyleId; score: number | null; weights: number }> {
  const f = styleFeatures(games)
  const checkScore = f.checkRate === null ? null : anchored(f.checkRate, CHECK_RATE)
  const captureScore = f.captureRate === null ? null : anchored(f.captureRate, CAPTURE_RATE)
  const pressureScore = f.pressureRate === null ? null : anchored(f.pressureRate, PRESSURE_RATE)
  const swingScore = f.swing === null ? null : anchored(f.swing, SWING)
  const quietScore = f.quietRate === null ? null : anchored(f.quietRate, QUIET_RATE)
  const defenseAccuracyScore = f.dropWhenWorse === null ? null : anchored(f.dropWhenWorse, DROP_WHEN_WORSE)
  const savedScore = f.savedShare === null ? null : anchored(f.savedShare, SAVED_RATE)
  const longScore = f.longShare === null ? null : anchored(f.longShare, LONG_SHARE)
  const tidyScore = f.ownDrop === null ? null : anchored(f.ownDrop, OWN_DROP)
  const noBlunderScore = f.blunderRate === null ? null : anchored(f.blunderRate, BLUNDER_RATE)

  // Sans situation de défense vécue (jamais dominé), le style défensif n'est pas mesurable :
  // l'absence d'échecs ne prouve pas une défense.
  const defensiveScore = savedScore === null && defenseAccuracyScore === null
    ? null
    : blend([[savedScore, 0.35], [defenseAccuracyScore, 0.35], [checkScore === null ? null : 100 - checkScore, 0.15], [pressureScore === null ? null : 100 - pressureScore, 0.15]])

  return [
    { id: 'aggressive', score: blend([[pressureScore, 0.4], [checkScore, 0.35], [captureScore, 0.25]]), weights: 3 },
    { id: 'tactical', score: blend([[swingScore, 0.45], [captureScore, 0.3], [checkScore, 0.25]]), weights: 3 },
    { id: 'positional', score: blend([[quietScore, 0.4], [longScore, 0.35], [swingScore === null ? null : 100 - swingScore, 0.25]]), weights: 3 },
    { id: 'defensive', score: defensiveScore, weights: 4 },
    { id: 'solid', score: blend([[tidyScore, 0.35], [noBlunderScore, 0.3], [swingScore === null ? null : 100 - swingScore, 0.2], [pressureScore === null ? null : 100 - pressureScore, 0.15]]), weights: 4 },
  ]
}

function dominantOf(games: AnalyzedGame[], minimum: number): PlayerStyleId | null {
  const usable = games.filter((game) => (game.moves?.length ?? 0) > 0 || (game.allMoves?.length ?? 0) > 0)
  if (usable.length < minimum) return null
  const ranked = styleScores(usable)
    .filter((item): item is { id: PlayerStyleId; score: number; weights: number } => item.score !== null)
    .sort((a, b) => b.score - a.score || a.weights - b.weights)
  if (ranked.length === 0) return null
  const values = ranked.map((item) => item.score)
  // Un profil où tous les styles se tiennent dans un mouchoir est équilibré.
  if (values[0] - values[values.length - 1] < 15) return null
  if (ranked[0].score < 55) return null
  return ranked[0].id
}

/**
 * Profil de style du joueur, à partir de décisions mesurées dans ses parties :
 * pression sur le roi adverse, échecs et prises, volatilité imputable à ses coups,
 * manœuvres silencieuses, longueur des parties, précision quand il est dominé,
 * positions sauvées et légèreté de ses erreurs. Chaque partie pèse autant qu'une
 * autre ; Blancs et Noirs sont aussi évalués séparément quand c'est possible.
 */
export function detectPlayerStyle(games: AnalyzedGame[]): PlayerStyleProfile {
  const usable = games.filter((game) => (game.moves?.length ?? 0) > 0 || (game.allMoves?.length ?? 0) > 0)
  const sufficient = usable.length >= 5
  const scored = styleScores(usable)
  const features = styleFeatures(usable)
  const dominant = sufficient ? dominantOf(games, 5) : null
  let secondary: PlayerStyleId | null = null
  if (dominant) {
    const ranked = scored
      .filter((item) => item.score !== null && item.id !== dominant)
      .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
    secondary = ranked[0]?.id ?? null
  }

  const whiteGames = usable.filter((game) => game.color === 'white')
  const blackGames = usable.filter((game) => game.color === 'black')
  const byColor = {
    white: whiteGames.length >= 3 ? dominantOf(whiteGames, 3) : null,
    black: blackGames.length >= 3 ? dominantOf(blackGames, 3) : null,
  }

  return {
    styles: scored.map(({ id, score }) => ({ id, score })),
    dominant,
    secondary,
    byColor,
    games: usable.length,
    sufficient,
    features,
  }
}
