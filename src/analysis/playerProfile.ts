import type { AnalyzedGame } from '../data/games'
import { computeMetrics, type DomainKey } from './metrics'

export type PlayerSkillStatus =
  | 'strength'
  | 'strength-improving'
  | 'strength-declining'
  | 'persistent-weakness'
  | 'weakness-improving'
  | 'declining'
  | 'progressing'
  | 'stable'
  | 'insufficient'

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
const IMPROVEMENT_THRESHOLD = 5
const STRENGTH_THRESHOLD = 70
const WEAKNESS_THRESHOLD = 55

/**
 * Construit un profil à partir de deux fenêtres chronologiques comparables.
 * Les scores de domaines différents ne sont jamais comparés entre eux.
 * Les domaines sans échantillon suffisant restent explicitement indéterminés.
 */
export function buildPlayerProfile(games: AnalyzedGame[]): PlayerProfile {
  const ordered = games
    .filter((game) => Number.isFinite(Date.parse(game.date)))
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
    const enough = recent.length >= MIN_GAMES
      && previous.length >= MIN_GAMES
      && domain.sampleSize >= MIN_POSITIONS
      && (old?.sampleSize ?? 0) >= MIN_POSITIONS
    const change = enough && old ? Math.round(domain.score - old.score) : null
    let status: PlayerSkillStatus = 'insufficient'

    if (enough && change !== null) {
      const improving = change >= IMPROVEMENT_THRESHOLD
      const declining = change <= -IMPROVEMENT_THRESHOLD
      if (domain.score >= STRENGTH_THRESHOLD) {
        status = improving ? 'strength-improving' : declining ? 'strength-declining' : 'strength'
      } else if (domain.score <= WEAKNESS_THRESHOLD) {
        status = improving ? 'weakness-improving' : 'persistent-weakness'
      } else {
        status = improving ? 'progressing' : declining ? 'declining' : 'stable'
      }
    }

    return {
      key: domain.key,
      status,
      score: domain.sampleSize > 0 ? domain.score : null,
      previousScore: old && old.sampleSize > 0 ? old.score : null,
      change,
      recentGames: recent.length,
      previousGames: previous.length,
      recentPositions: domain.sampleSize,
      previousPositions: old?.sampleSize ?? 0,
    }
  })

  const trainingFocus: PlayerTrainingFocus[] = []
  const persistent = skills
    .filter((skill) => skill.status === 'persistent-weakness')
    .sort((a, b) => (a.score ?? 100) - (b.score ?? 100))
  const improvingWeaknesses = skills
    .filter((skill) => skill.status === 'weakness-improving')
    .sort((a, b) => (a.score ?? 0) - (b.score ?? 0))
  const decliningStrengths = skills
    .filter((skill) => skill.status === 'strength-declining')
    .sort((a, b) => (a.change ?? 0) - (b.change ?? 0))
  const strengths = skills
    .filter((skill) => skill.status === 'strength' || skill.status === 'strength-improving')
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))

  for (const skill of persistent.slice(0, 2)) {
    trainingFocus.push({ key: skill.key, kind: 'target', reason: 'Faiblesse observée sur deux périodes comparables.' })
  }
  for (const skill of improvingWeaknesses.slice(0, 1)) {
    trainingFocus.push({ key: skill.key, kind: 'consolidate', reason: 'La compétence progresse : consolider sans surentraîner.' })
  }
  for (const skill of decliningStrengths.slice(0, 1)) {
    trainingFocus.push({ key: skill.key, kind: 'consolidate', reason: 'Une compétence forte montre un recul récent à vérifier.' })
  }
  for (const skill of strengths.slice(0, 1)) {
    if (!trainingFocus.some((item) => item.key === skill.key)) {
      trainingFocus.push({ key: skill.key, kind: 'maintain', reason: 'Entretenir ce point fort pour éviter la régression.' })
    }
  }

  return {
    analyzedGames: ordered.length,
    recentGames: recent.length,
    previousGames: previous.length,
    skills,
    trainingFocus,
  }
}
