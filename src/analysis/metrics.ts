import { winPercent } from './winPercent'
import { summarizeDecisionQuality, type DecisionQualitySummary } from './metricsV2'
import { summarizeAnalysisCoverage, type AnalysisCoverage } from './analysisCoverage'
import type { AnalyzedGame, AnalyzedPly, MoveRecord } from '../data/games'
import type { ErrorCategory } from '../chess/parse'
import { detectTacticalThemes, type TacticalThemeReport } from './tacticalThemes'
import { detectSkillDiagnostics, type SkillDiagnostic } from './skillDiagnostics'
import { buildTrainingRecommendations, type TrainingRecommendation } from './trainingRecommendations'

export type DomainKey =
  | 'opening'
  | 'middlegame'
  | 'endgame'
  | 'tactics'
  | 'antiblunder'
  | 'conversion'
  | 'recovery'
  | 'consistency'

export interface DomainScore {
  key: DomainKey
  /** null quand le domaine n'a aucune observation exploitable : absence de donnée, pas un score. */
  score: number | null
  sampleSize: number
}

export interface SkillRating {
  key: DomainKey
  rating: number | null
  delta: number | null
  sampleSize: number
}

// Estimation interne Tempo : on ancre les domaines sur le classement rapide réel,
// puis on ajuste selon les écarts de qualité observés. Ce n'est pas un Elo officiel.
export function estimateSkillRatings(domains: DomainScore[], anchorRating: number): SkillRating[] {
  const observed = domains.filter((domain) => domain.sampleSize > 0 && domain.score !== null)
  const baseline = mean(observed.map((domain) => domain.score as number)) ?? 50
  return domains.map((domain) => {
    const score = domain.score
    const hasData = domain.sampleSize > 0 && score !== null
    const delta = hasData ? Math.round((score - baseline) * 8) : null
    return {
      key: domain.key,
      rating: hasData ? Math.max(400, Math.min(3000, anchorRating + (delta ?? 0))) : null,
      delta,
      sampleSize: domain.sampleSize,
    }
  })
}

const MATE_CP = 10000

export { winPercent }

export function moveAccuracy(wpBefore: number, wpAfter: number): number {
  return accuracyFromDrop(Math.max(0, wpBefore - wpAfter))
}

function accuracyFromDrop(dropWp: number): number {
  return Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * dropWp) - 3.1669))
}

function myPerspCp(move: MoveRecord, color: 'white' | 'black'): number {
  return color === 'white' ? move.beforeCp : -move.beforeCp
}

/** Perte de chances de gain, ou null si l'évaluation stockée est invalide :
 * une évaluation absente ne doit jamais compter comme un coup parfait. */
function myLossWp(move: MoveRecord, color: 'white' | 'black'): number | null {
  const beforeCp = color === 'white' ? move.beforeCp : -move.beforeCp
  const afterCp = color === 'white' ? move.afterCp : -move.afterCp
  if (!Number.isFinite(beforeCp) || !Number.isFinite(afterCp)) return null
  return Math.max(0, winPercent(beforeCp) - winPercent(afterCp))
}

function mean(values: number[]): number | null {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null
}

function clamp(value: number, lo = 0, hi = 100): number {
  return Math.max(lo, Math.min(hi, value))
}

interface PlyLoss {
  ply: number
  drop: number
}

/** Plus les chances de gain bougent autour d'un coup, plus la position est critique. */
function volatility(curve: number[], ply: number): number {
  const size = clamp(Math.floor(curve.length / 10), 2, 8)
  const start = clamp(ply - Math.floor(size / 2) + 1, 0, Math.max(0, curve.length - size))
  const window = curve.slice(start, start + size)
  const average = mean(window) ?? 0
  return clamp(Math.sqrt(mean(window.map((v) => (v - average) ** 2)) ?? 0), 0.5, 12)
}

/**
 * Note d'une partie, sur le principe publié par Lichess (lichess.org/page/accuracy) : moitié
 * moyenne pondérée par la volatilité, moitié moyenne harmonique, qui fait peser les mauvais coups.
 * Implémentation propre à Tempo : les chiffres peuvent différer de ceux de Lichess.
 * Sans la courbe complète (anciennes analyses), on garde la moyenne simple.
 */
function accuracyOf(losses: PlyLoss[], allCp: number[] | undefined): number | null {
  if (losses.length === 0) return null
  const accs = losses.map((loss) => accuracyFromDrop(loss.drop))
  if (!allCp || !losses.every((loss) => loss.ply >= 0 && loss.ply + 1 < allCp.length)) {
    return Math.round(mean(accs)!)
  }
  const curve = allCp.map(winPercent)
  const weights = losses.map((loss) => volatility(curve, loss.ply))
  const weighted = accs.reduce((sum, acc, i) => sum + acc * weights[i], 0) / weights.reduce((a, b) => a + b, 0)
  // Plancher à 1 : un seul coup noté 0 annulerait sinon toute la moyenne harmonique.
  const harmonic = accs.length / accs.reduce((sum, acc) => sum + 1 / Math.max(1, acc), 0)
  return Math.round((weighted + harmonic) / 2)
}

export function gameAccuracy(game: AnalyzedGame): number | null {
  const losses = (game.moves ?? []).flatMap((move) => {
    const drop = myLossWp(move, game.color)
    return drop === null ? [] : [{ ply: move.ply, drop }]
  })
  return accuracyOf(losses, game.allCp)
}

/**
 * Précision d'un camp à partir de la courbe d'évaluation (point de vue Blancs). La perte est
 * mesurée du point de vue du camp qui joue : la gaffe adverse compte bien contre l'adversaire.
 */
export function curveAccuracy(allCp: number[], plies: number[], side: 'white' | 'black'): number | null {
  const sign = side === 'white' ? 1 : -1
  const losses = plies
    .filter((ply) => Number.isFinite(allCp[ply]) && Number.isFinite(allCp[ply + 1]))
    .map((ply) => ({ ply, drop: Math.max(0, winPercent(allCp[ply] * sign) - winPercent(allCp[ply + 1] * sign)) }))
  return accuracyOf(losses, allCp)
}

/** Perte de chances de gain d'un demi-coup analysé pour les deux camps (point de vue Blancs stocké). */
function plyLossWp(ply: AnalyzedPly): number | null {
  if (!Number.isFinite(ply.beforeCp) || !Number.isFinite(ply.afterCp)) return null
  const sign = ply.color === 'white' ? 1 : -1
  return Math.max(0, winPercent(ply.beforeCp * sign) - winPercent(ply.afterCp * sign))
}

/**
 * Précision de l'adversaire, calculée sur les demi-coups des deux camps quand
 * l'analyse les contient. null pour les parties sans cette analyse (anciennes
 * imports) : absence de donnée, pas une note.
 */
export function opponentAccuracy(game: AnalyzedGame): number | null {
  const losses = (game.allMoves ?? [])
    .filter((ply) => ply.color !== game.color)
    .flatMap((ply) => {
      const drop = plyLossWp(ply)
      return drop === null ? [] : [{ ply: ply.ply, drop }]
    })
  return accuracyOf(losses, game.allCp)
}

export interface PlayerMetrics {
  accuracy: number | null
  opponentAccuracy: number | null
  blundersPerGame: number
  domains: DomainScore[]
  tacticalThemes: TacticalThemeReport
  skillDiagnostics: SkillDiagnostic[]
  trainingRecommendations: TrainingRecommendation[]
  analysisCoverage: AnalysisCoverage
  decisionQuality: DecisionQualitySummary
}

interface PlayerMove {
  move: MoveRecord
  color: 'white' | 'black'
}

export function computeMetrics(games: AnalyzedGame[]): PlayerMetrics {
  const withMoves = games.filter((g) => (g.moves ?? []).length > 0)

  const accuracies = withMoves.map((g) => gameAccuracy(g)).filter((a): a is number => a !== null)
  const accuracy = accuracies.length ? Math.round(mean(accuracies)!) : null
  const opponentAccuracies = withMoves.map((g) => opponentAccuracy(g)).filter((a): a is number => a !== null)
  const opponentAccuracyMean = opponentAccuracies.length ? Math.round(mean(opponentAccuracies)!) : null

  // Les parties importées sans coups analysés ne doivent pas diluer les statistiques.
  const blunders = withMoves.reduce((n, g) => n + g.errors.filter((e) => e.category === 'blunder').length, 0)
  const blundersPerGame = withMoves.length ? Math.round((blunders / withMoves.length) * 10) / 10 : 0

  const skillDiagnostics = detectSkillDiagnostics(withMoves)

  return {
    accuracy,
    opponentAccuracy: opponentAccuracyMean,
    blundersPerGame,
    domains: computeDomains(withMoves, withMoves),
    tacticalThemes: detectTacticalThemes(withMoves),
    skillDiagnostics,
    trainingRecommendations: buildTrainingRecommendations(skillDiagnostics),
    analysisCoverage: summarizeAnalysisCoverage(games),
    decisionQuality: summarizeDecisionQuality(games),
  }
}

function domainOfMoves(moves: PlayerMove[]): number | null {
  const accs = moves
    .map(({ move, color }) => {
      const loss = myLossWp(move, color)
      return loss === null ? null : accuracyFromDrop(loss)
    })
    .filter((acc): acc is number => acc !== null)
  if (accs.length === 0) return null
  return Math.round(mean(accs)!)
}

function computeDomains(
  withMoves: AnalyzedGame[],
  allGames: AnalyzedGame[],
): DomainScore[] {
  // Conserver la couleur de chaque partie : le point de vue du joueur change
  // lorsqu'il alterne entre les Blancs et les Noirs.
  const allMoves: PlayerMove[] = withMoves.flatMap((game) =>
    (game.moves ?? []).map((move) => ({ move, color: game.color })),
  )
  const inPhase = (test: (move: MoveRecord) => boolean) =>
    allMoves.filter(({ move }) => test(move))

  // La phase dépend d'abord du matériel réellement présent, pas d'un seuil de coups.
  // Les anciennes analyses sans FEN gardent un repli temporel explicite.
  const phaseOf = (move: MoveRecord): 'opening' | 'middlegame' | 'endgame' => {
    if (!move.fen) {
      if (move.ply < 10) return 'opening'
      if (move.ply >= 25) return 'endgame'
      return 'middlegame'
    }
    const placement = move.fen.split(' ')[0]
    const phaseWeight = [...placement].reduce((total, piece) => {
      switch (piece.toLowerCase()) {
        case 'q': return total + 4
        case 'r': return total + 2
        case 'b':
        case 'n': return total + 1
        default: return total
      }
    }, 0)
    if (phaseWeight <= 6) return 'endgame'
    if (phaseWeight >= 18 && move.ply < 20) return 'opening'
    return 'middlegame'
  }
  const openingMoves = inPhase((move) => phaseOf(move) === 'opening')
  const middlegameMoves = inPhase((move) => phaseOf(move) === 'middlegame')
  const endgameMoves = inPhase((move) => phaseOf(move) === 'endgame')
  const opening = domainOfMoves(openingMoves)
  const middlegame = domainOfMoves(middlegameMoves)
  const endgame = domainOfMoves(endgameMoves)

  // Taux de coups sans gaffe : indicateur descriptif, pas une note de compétence.
  // On compte les demi-coups distincts pour éviter qu'une erreur dupliquée
  // dans les données ne pénalise plusieurs fois la même décision.
  const blunderPlies = allGames.reduce((count, game) => {
    const plies = new Set(game.errors.filter((error) => error.category === 'blunder').map((error) => error.ply))
    return count + plies.size
  }, 0)
  const antiblunder = allMoves.length
    ? clamp(((allMoves.length - Math.min(blunderPlies, allMoves.length)) / allMoves.length) * 100)
    : null

  const winningMoves = allMoves.filter(({ move, color }) => {
    const cp = myPerspCp(move, color)
    return Number.isFinite(cp) && winPercent(cp) >= 80
  })
  const keptWinning = winningMoves.filter(({ move, color }) => {
    const loss = myLossWp(move, color)
    return loss !== null && loss < 5
  })
  const conversion = winningMoves.length
    ? Math.round((keptWinning.length / winningMoves.length) * 100)
    : null

  const afterBlunderMoves: number[] = []
  for (const game of withMoves) {
    const moves = game.moves ?? []
    moves.forEach((move, i) => {
      if (i === 0) return
      const prevLoss = myLossWp(moves[i - 1], game.color)
      const loss = myLossWp(move, game.color)
      if (prevLoss !== null && prevLoss >= 10 && loss !== null) afterBlunderMoves.push(accuracyFromDrop(loss))
    })
  }
  const recoveryMean = mean(afterBlunderMoves)
  const recovery = recoveryMean === null ? null : Math.round(recoveryMean)

  const drops = allMoves
    .map(({ move, color }) => myLossWp(move, color))
    .filter((drop): drop is number => drop !== null)
  const avg = mean(drops) ?? 0
  const variance = drops.length ? mean(drops.map((d) => (d - avg) ** 2))! : 0
  const consistency = drops.length ? clamp(100 - Math.sqrt(variance) * 6) : null

  // La précision générale ne détecte pas les motifs tactiques : aucune donnée
  // tactique n'est publiée tant qu'un détecteur dédié n'existe pas.
  const scores: Record<DomainKey, number | null> = {
    opening,
    middlegame,
    endgame,
    tactics: null,
    antiblunder: antiblunder === null ? null : Math.round(antiblunder),
    conversion,
    recovery,
    consistency: consistency === null ? null : Math.round(consistency),
  }

  const sampleSizes: Record<DomainKey, number> = {
    opening: openingMoves.length,
    middlegame: middlegameMoves.length,
    endgame: endgameMoves.length,
    tactics: 0,
    antiblunder: allMoves.length,
    conversion: winningMoves.length,
    recovery: afterBlunderMoves.length,
    consistency: allMoves.length,
  }

  return (Object.keys(scores) as DomainKey[]).map((key) => ({ key, score: scores[key], sampleSize: sampleSizes[key] }))
}

// Un domaine n'entre dans le classement d'entraînement qu'après 20 observations.
// Cela évite qu'un thème rare, mesuré sur quelques positions, devienne artificiellement prioritaire.
export const MIN_DOMAIN_SAMPLE_SIZE = 20

export function worstDomains(domains: DomainScore[], count: number): DomainScore[] {
  return domains
    .filter((domain) => domain.sampleSize >= MIN_DOMAIN_SAMPLE_SIZE && domain.score !== null)
    .slice()
    .sort((a, b) => (a.score ?? 0) - (b.score ?? 0))
    .slice(0, count)
}

export function categoryCounts(games: AnalyzedGame[]): Record<ErrorCategory, number> {
  const acc: Record<ErrorCategory, number> = { blunder: 0, mistake: 0, inaccuracy: 0 }
  for (const g of games) for (const e of g.errors) acc[e.category]++
  return acc
}

export type RatingMode = 'rapid' | 'blitz' | 'bullet'

export function ratingSeries(games: AnalyzedGame[], mode?: RatingMode): { date: number; rating: number }[] {
  return games
    .filter((g) => typeof g.myRating === 'number')
    .filter((g) => !mode || g.timeClass === mode)
    .slice()
    .sort((a, b) => +new Date(a.date) - +new Date(b.date))
    .map((g) => ({ date: +new Date(g.date), rating: g.myRating as number }))
}

export function sparklinePath(values: number[], width: number, height: number, pad = 2): string {
  if (values.length < 2) return ''
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1
  return values
    .map((v, i) => {
      const x = pad + (i / (values.length - 1)) * (width - 2 * pad)
      const y = height - pad - ((v - min) / span) * (height - 2 * pad)
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`
    })
    .join(' ')
}

export function sanitizeCpSeries(moves: MoveRecord[] | undefined, color: 'white' | 'black'): number[] {
  if (!moves) return []
  return moves.map((m) => clampCp(color === 'white' ? m.beforeCp : -m.beforeCp))
}

function clampCp(cp: number): number {
  return Math.max(-MATE_CP, Math.min(MATE_CP, cp))
}
