import type { ThemeProgress } from '../data/trainingProgress'
import { difficultyForRating } from './tacticalRating'

export type PuzzleDifficulty = 'easiest' | 'easier' | 'normal' | 'harder' | 'hardest'

export interface PuzzlePlan {
  /** Thème Tempo à l'origine du choix (null pour un thème libre sans équivalent). */
  theme: string | null
  /** Thème Lichess demandé à l'API. */
  angle: string
  difficulty: PuzzleDifficulty
  /** Pourquoi ce thème : une faiblesse repérée, un thème de base (rien de connu), ou un choix libre. */
  source: 'weakness' | 'basics' | 'free'
}

/** Correspondance entre les thèmes détectés dans tes parties et les thèmes de problèmes Lichess. */
export const LICHESS_ANGLE: Record<string, string> = {
  fork: 'fork',
  'double-check': 'doubleCheck',
  pin: 'pin',
  skewer: 'skewer',
  'discovered-attack': 'discoveredAttack',
  promotion: 'promotion',
  sacrifice: 'sacrifice',
  mate: 'mate',
  'hanging-piece': 'hangingPiece',
  deflection: 'deflection',
  attraction: 'attraction',
  'quiet-move': 'quietMove',
  'trapped-piece': 'trappedPiece',
}

/** Thèmes proposés au choix libre (identifiants Lichess). */
export const PUZZLE_THEMES: { angle: string; fr: string; en: string }[] = [
  { angle: 'fork', fr: 'Fourchette', en: 'Fork' },
  { angle: 'pin', fr: 'Clouage', en: 'Pin' },
  { angle: 'skewer', fr: 'Enfilade', en: 'Skewer' },
  { angle: 'discoveredAttack', fr: 'Attaque à la découverte', en: 'Discovered attack' },
  { angle: 'doubleCheck', fr: 'Échec double', en: 'Double check' },
  { angle: 'mate', fr: 'Mat', en: 'Checkmate' },
  { angle: 'mateIn3', fr: 'Mat en 3', en: 'Mate in 3' },
  { angle: 'sacrifice', fr: 'Sacrifice', en: 'Sacrifice' },
  { angle: 'deflection', fr: 'Déviation', en: 'Deflection' },
  { angle: 'attraction', fr: 'Attraction', en: 'Attraction' },
  { angle: 'quietMove', fr: 'Coup silencieux', en: 'Quiet move' },
  { angle: 'defensiveMove', fr: 'Coup défensif', en: 'Defensive move' },
  { angle: 'zugzwang', fr: 'Zugzwang', en: 'Zugzwang' },
  { angle: 'trappedPiece', fr: 'Pièce enfermée', en: 'Trapped piece' },
  { angle: 'hangingPiece', fr: 'Pièce en prise', en: 'Hanging piece' },
  { angle: 'exposedKing', fr: 'Roi exposé', en: 'Exposed king' },
  { angle: 'kingsideAttack', fr: 'Attaque sur l’aile roi', en: 'Kingside attack' },
  { angle: 'advancedPawn', fr: 'Pion avancé', en: 'Advanced pawn' },
  { angle: 'promotion', fr: 'Promotion', en: 'Promotion' },
  { angle: 'pawnEndgame', fr: 'Finale de pions', en: 'Pawn endgame' },
  { angle: 'rookEndgame', fr: 'Finale de tours', en: 'Rook endgame' },
]

/** Thèmes de base quand on ne connaît encore aucune faiblesse. */
const FUNDAMENTALS = ['fork', 'pin', 'mate', 'discovered-attack', 'skewer']
/** Poids du 1er, 2e, 3e, 4e thème prioritaire : on insiste sur le plus faible sans oublier les autres. */
const RANK_WEIGHTS = [5, 3, 2, 1]
const MIN_ATTEMPTS_FOR_DIFFICULTY = 5

export function themeForAngle(angle: string): string | null {
  return Object.entries(LICHESS_ANGLE).find(([, value]) => value === angle)?.[0] ?? null
}

/**
 * Adapte la difficulté demandée à Lichess à ton niveau sur ce thème.
 * Avec une note tactique mesurée (`ratings`, au moins cinq problèmes), on s'en sert ; sinon on retombe sur le taux
 * de réussite aux exercices. En dessous de cinq tentatives, on ne conclut rien : difficulté normale.
 */
export function difficultyFor(
  theme: string | null,
  progress: ThemeProgress[],
  ratings: Record<string, number> = {},
): PuzzleDifficulty {
  if (theme && ratings[theme] !== undefined) return difficultyForRating(ratings[theme])
  const record = theme ? progress.find((item) => item.theme === theme) : undefined
  if (!record || record.attempts < MIN_ATTEMPTS_FOR_DIFFICULTY) return 'normal'
  const rate = record.recentIndependentRate ?? record.independent / record.attempts
  if (rate >= 0.8) return 'harder'
  if (rate < 0.4) return 'easier'
  return 'normal'
}

export function planForAngle(angle: string, progress: ThemeProgress[], ratings: Record<string, number> = {}): PuzzlePlan {
  const theme = themeForAngle(angle)
  return { theme, angle, difficulty: difficultyFor(theme, progress, ratings), source: 'free' }
}

/**
 * Choisit le prochain thème : tirage pondéré parmi les thèmes prioritaires (le plus faible est le plus probable),
 * ou parmi les bases si aucune faiblesse n'est connue. `random` doit renvoyer un nombre dans [0, 1[.
 */
export function choosePuzzlePlan(
  priorities: string[],
  progress: ThemeProgress[],
  random: () => number,
  ratings: Record<string, number> = {},
): PuzzlePlan {
  const known = priorities.filter((theme) => LICHESS_ANGLE[theme]).slice(0, RANK_WEIGHTS.length)
  const pool = known.length > 0 ? known : FUNDAMENTALS
  const weights = known.length > 0 ? known.map((_, index) => RANK_WEIGHTS[index]) : pool.map(() => 1)
  const total = weights.reduce((sum, weight) => sum + weight, 0)
  let draw = Math.min(Math.max(random(), 0), 0.999999) * total
  let chosen = pool[pool.length - 1]
  for (let index = 0; index < pool.length; index += 1) {
    draw -= weights[index]
    if (draw < 0) { chosen = pool[index]; break }
  }
  return {
    theme: chosen,
    angle: LICHESS_ANGLE[chosen],
    difficulty: difficultyFor(chosen, progress, ratings),
    source: known.length > 0 ? 'weakness' : 'basics',
  }
}
