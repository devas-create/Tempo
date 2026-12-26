import type { AnalyzedGame } from '../data/games'
import { computeMetrics, type DomainKey } from './metrics'

export type PlayerSkillStatus = 'declining' | 'progressing' | 'stable' | 'insufficient'

export interface PlayerSkillProfile {
  key: DomainKey
  status: PlayerSkillStatus
  score: number | null
  previousScore: number | null
  change: number | null
  recentGames: number
  previousGames: number
  recentPositions: number
  previousPositions: number
}

export interface PlayerTrainingFocus {
  key: DomainKey
  kind: 'target' | 'consolidate' | 'maintain'
  reason: string
}

export interface PlayerProfile {
  analyzedGames: number
  recentGames: number
  previousGames: number
  skills: PlayerSkillProfile[]
  trainingFocus: PlayerTrainingFocus[]
}

const WINDOW_SIZE = 10
const MIN_GAMES = 5
const MIN_POSITIONS = 20
const CHANGE_THRESHOLD = 5

/**
 * Produit des axes de suivi à partir des évolutions observées.
 * Une baisse est à vérifier, pas une preuve de faiblesse ; une progression
 * mérite d'être consolidée ; les mesures stables restent visibles comme axes de suivi.
 */
export function buildTrainingFocus(skills: PlayerSkillProfile[]): PlayerTrainingFocus[] {
  const focus: PlayerTrainingFocus[] = []
  const ordered = (status: PlayerSkillStatus, compare: (a: PlayerSkillProfile, b: PlayerSkillProfile) => number) =>
    skills.filter((skill) => skill.status === status).sort(compare)

  // Les scores des domaines ne sont pas étalonnés entre eux : une valeur basse
  // ne suffit donc pas à déclarer une faiblesse. On ne propose un axe que si
  // la mesure propre à ce domaine recule ou progresse entre deux fenêtres.
  for (const skill of ordered('declining', (a, b) => (a.change ?? 0) - (b.change ?? 0))) {
    focus.push({
      key: skill.key,
      kind: 'target',
      reason: 'Baisse récente de la mesure sur deux périodes comparables ; à vérifier avant de conclure à une faiblesse.',
    })
  }
  for (const skill of ordered('progressing', (a, b) => (a.change ?? 0) - (b.change ?? 0))) {
    focus.push({
      key: skill.key,
      kind: 'consolidate',
      reason: 'La mesure progresse ; consolider et vérifier que cette évolution se maintient.',
    })
  }
  for (const skill of ordered('stable', (a, b) => a.key.localeCompare(b.key))) {
    focus.push({
      key: skill.key,
      kind: 'maintain',
      reason: 'Mesure stable sur les deux périodes ; conserver cet axe dans le suivi sans le qualifier de point fort.',
    })
  }
  return focus
}

/**
 * Construit un profil à partir de deux fenêtres chronologiques comparables.
 * Les scores de domaines différents ne sont jamais comparés entre eux.
 * Les domaines sans échantillon suffisant restent explicitement indéterminés.
 */
export function buildPlayerProfile(games: AnalyzedGame[]): PlayerProfile {
  // Le profil compare uniquement les parties qui contiennent réellement des coups analysés.
  // Une partie importée sans données de coups ne doit pas remplir une fenêtre ni masquer
  // une partie exploitable plus ancienne.
  const ordered = games
    .filter((game) => Number.isFinite(Date.parse(game.date)) && (game.moves?.length ?? 0) > 0)
    .slice()
    .sort((a, b) => Date.parse(a.date) - Date.parse(b.date))
  const recent = ordered.slice(-WINDOW_SIZE)
  const previous = ordered.slice(-WINDOW_SIZE * 2, -WINDOW_SIZE)
  const recentMetrics = computeMetrics(recent)
  const previousMetrics = computeMetrics(previous)
  const previousByKey = new Map(previousMetrics.domains.map((domain) => [domain.key, domain] as const))

  // La stabilité des pertes n'est pas une compétence : un score élevé peut aussi refléter des pertes constamment importantes.
  const skills = recentMetrics.domains.filter((domain) => domain.key !== 'consistency').map((domain): PlayerSkillProfile => {
    const old = previousByKey.get(domain.key)
    const currentScore = domain.score
    const previousScore = old?.score ?? null
    const enough = recent.length >= MIN_GAMES
      && previous.length >= MIN_GAMES
      && domain.sampleSize >= MIN_POSITIONS
      && (old?.sampleSize ?? 0) >= MIN_POSITIONS
      && currentScore !== null
      && previousScore !== null
    const change = enough ? Math.round(currentScore - previousScore) : null
    let status: PlayerSkillStatus = 'insufficient'

    if (enough && change !== null) {
      // On juge uniquement l'évolution du même indicateur dans le temps.
      // Les seuils absolus communs (ex. 55/100 = faiblesse) seraient trompeurs :
      // précision, conversion et fréquence de gaffes ne partagent pas la même échelle.
      status = change >= CHANGE_THRESHOLD
        ? 'progressing'
        : change <= -CHANGE_THRESHOLD
          ? 'declining'
          : 'stable'
    }

    return {
      key: domain.key,
      status,
      score: currentScore,
      previousScore,
      change,
      recentGames: recent.length,
      previousGames: previous.length,
      recentPositions: domain.sampleSize,
      previousPositions: old?.sampleSize ?? 0,
    }
  })

  const trainingFocus = buildTrainingFocus(skills)

  return {
    analyzedGames: ordered.length,
    recentGames: recent.length,
    previousGames: previous.length,
    skills,
    trainingFocus,
  }
}
