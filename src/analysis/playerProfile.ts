import type { AnalyzedGame } from '../data/games'
import { isPlayerVerified } from './analyze'
import { compareDomains, COMPARED_DOMAINS, comparisonFor, sideValues, total, type ComparedDomain } from './domainComparison'
import type { DomainKey } from './metrics'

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
  /** Nettement sous tes adversaires sur les parties récentes. */
  behind?: boolean
}

export interface PlayerTrainingFocus {
  key: DomainKey
  kind: 'target' | 'consolidate' | 'maintain'
  cause: 'declining' | 'behind' | 'progressing' | 'stable'
  reason: string
}

export interface PlayerProfile {
  analyzedGames: number
  recentGames: number
  previousGames: number
  skills: PlayerSkillProfile[]
  trainingFocus: PlayerTrainingFocus[]
}

/** Des périodes longues : sur 10 parties, les écarts entre deux périodes sont surtout du hasard. */
export const WINDOW_SIZE = 50
export const MIN_GAMES = 15
export const MIN_POSITIONS = 40
/** Un changement n'est annoncé que s'il dépasse nettement le hasard, et pèse quelques points. */
const CHANGE_MIN_Z = 3
const CHANGE_THRESHOLD = 3
const COMPARISON_GAMES = 50

/**
 * Produit des axes de suivi : d'abord ce qui recule, puis ce qui est nettement sous les adversaires,
 * puis ce qui progresse. Le reste est suivi sans être présenté comme une force ou une faiblesse.
 */
export function buildTrainingFocus(skills: PlayerSkillProfile[]): PlayerTrainingFocus[] {
  const reasons: Record<PlayerTrainingFocus['cause'], string> = {
    declining: 'En net recul par rapport à la période précédente.',
    behind: 'Nettement moins bien que tes adversaires dans les mêmes parties.',
    progressing: 'En net progrès par rapport à la période précédente ; à consolider.',
    stable: 'Pas de changement visible.',
  }
  const entry = (skill: PlayerSkillProfile, kind: PlayerTrainingFocus['kind'], cause: PlayerTrainingFocus['cause']) =>
    ({ key: skill.key, kind, cause, reason: reasons[cause] })
  const byChange = (a: PlayerSkillProfile, b: PlayerSkillProfile) => (a.change ?? 0) - (b.change ?? 0)

  const declining = skills.filter((skill) => skill.status === 'declining').sort(byChange)
  const behind = skills.filter((skill) => skill.behind && skill.status !== 'declining')
  const progressing = skills.filter((skill) => skill.status === 'progressing' && !skill.behind).sort(byChange)
  const stable = skills.filter((skill) => skill.status === 'stable' && !skill.behind).sort((a, b) => a.key.localeCompare(b.key))
  return [
    ...declining.map((skill) => entry(skill, 'target', 'declining')),
    ...behind.map((skill) => entry(skill, 'target', 'behind')),
    ...progressing.map((skill) => entry(skill, 'consolidate', 'progressing')),
    ...stable.map((skill) => entry(skill, 'maintain', 'stable')),
  ]
}

interface Measure {
  mean: number | null
  variance: number
  count: number
}

/** Moyenne d'un domaine sur une période, avec une incertitude calculée partie par partie. */
function measure(games: AnalyzedGame[], key: ComparedDomain): Measure {
  const values = games.map((game) => sideValues(game, game.color)[key])
  const count = total(values.map((v) => v.length))
  if (count === 0 || games.length < 2) return { mean: null, variance: 0, count }
  const mean = total(values.map(total)) / count
  const spread = total(values.map((v) => ((total(v) - mean * v.length) / count) ** 2))
  return { mean, variance: (games.length / (games.length - 1)) * spread, count }
}

/**
 * Compare les dernières parties à autant de parties juste avant.
 * Les scores de domaines différents ne sont jamais comparés entre eux.
 * Les domaines sans échantillon suffisant restent explicitement indéterminés.
 */
export function buildPlayerProfile(games: AnalyzedGame[]): PlayerProfile {
  // Seules les parties vérifiées entrent dans le profil : mélanger analyse rapide et analyse
  // vérifiée ferait apparaître un progrès ou un recul qui vient du moteur, pas de toi.
  const ordered = games
    .filter((game) => Number.isFinite(Date.parse(game.date)) && isPlayerVerified(game))
    .slice()
    .sort((a, b) => Date.parse(a.date) - Date.parse(b.date))
  const size = Math.min(WINDOW_SIZE, Math.floor(ordered.length / 2))
  const recent = size ? ordered.slice(-size) : []
  const previous = size ? ordered.slice(-size * 2, -size) : []
  const versus = compareDomains(ordered.slice(-COMPARISON_GAMES)).domains

  const skills = COMPARED_DOMAINS.map((key): PlayerSkillProfile => {
    const now = measure(recent, key)
    const old = measure(previous, key)
    const enough = size >= MIN_GAMES && now.count >= MIN_POSITIONS && old.count >= MIN_POSITIONS
      && now.mean !== null && old.mean !== null
    let status: PlayerSkillStatus = 'insufficient'
    let change: number | null = null

    if (enough) {
      const difference = now.mean! - old.mean!
      const spread = Math.sqrt(now.variance + old.variance)
      const clear = Math.abs(difference) >= CHANGE_THRESHOLD && Math.abs(difference) >= CHANGE_MIN_Z * spread
      change = Math.round(difference)
      status = !clear ? 'stable' : difference > 0 ? 'progressing' : 'declining'
    }

    return {
      key,
      status,
      score: now.mean === null ? null : Math.round(now.mean),
      previousScore: old.mean === null ? null : Math.round(old.mean),
      change,
      recentGames: recent.length,
      previousGames: previous.length,
      recentPositions: now.count,
      previousPositions: old.count,
      behind: comparisonFor(versus, key)?.verdict === 'worse',
    }
  })

  return {
    analyzedGames: ordered.length,
    recentGames: recent.length,
    previousGames: previous.length,
    skills,
    trainingFocus: buildTrainingFocus(skills),
  }
}
