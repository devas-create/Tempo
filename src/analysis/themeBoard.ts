import { Chess } from 'chess.js'
import { winPercent } from './winPercent'
import { detectSkillDiagnostics, missedPositions, skillDiagnosticsPerGame, type DiagnosticThemeId, type SkillDiagnostic, type GameThemeCounts } from './skillDiagnostics'
import { getSkillTheme, skillFamilies, type SkillFamily } from './skillTaxonomy'
import type { AnalyzedGame, MoveRecord } from '../data/games'

/**
 * Tableau par thème. Les « situations » se lisent directement sur l'échiquier (matériel,
 * échec, type du meilleur coup) : pas de détecteur à fiabiliser. Chacune est comparée aux
 * autres coups du même joueur, seule référence honnête tant qu'on n'a pas d'autres joueurs.
 */

/**
 * La référence d'une situation est l'adversaire, pas la moyenne du joueur. Tout le monde se
 * trompe davantage en avantage et moins en difficulté (il n'y a plus grand-chose à perdre) :
 * comparer à sa propre moyenne signalait ces effets universels comme des faiblesses
 * personnelles. Les adversaires, appariés par le classement et dans les mêmes parties,
 * les annulent.
 */

/** Une erreur sérieuse : au moins 20 points de chances de gain perdus. */
export const ERROR_DROP = 20
export const MIN_ROW_MOVES = 30
export const MIN_ROW_GAMES = 5
/** Erreurs observées, joueur et adversaires réunis, avant de conclure quoi que ce soit. */
export const MIN_ROW_ERRORS = 10
/** En écarts-types : élevé, car on regarde beaucoup de lignes à la fois. */
export const MIN_Z = 2.5

export type GroupKey = 'endgame' | 'toFind' | 'position'

export interface Example {
  gameId: string
  ply: number
  san: string
  opponent: string
  date: string
}

export interface SituationRow {
  key: string
  group: GroupKey
  moves: number
  errors: number
  rate: number
  /** Taux attendu : celui des adversaires dans la même situation, ramené au niveau du joueur. */
  reference: number
  verdict: 'weak' | 'strong' | 'normal' | 'unknown'
  /** Erreurs en plus de ce qui était attendu. */
  excess: number
  examples: Example[]
}

export interface MotifRow {
  id: DiagnosticThemeId
  found: number
  missed: number
  examples: { gameId: string; ply: number; opponent: string }[]
}

export interface FamilyRow {
  id: SkillFamily
  found: number
  missed: number
  opportunities: number
  gamesWithOpportunities: number
  themes: { id: DiagnosticThemeId; found: number; missed: number }[]
}

export interface ThemeBoard {
  games: number
  moves: number
  errors: number
  situations: SituationRow[]
  families: FamilyRow[]
  motifs: MotifRow[]
}

/**
 * Regroupe les motifs déjà détectés par famille pédagogique.
 * Les compteurs sont des occurrences de motifs, pas des coups uniques : un même
 * coup peut créer plusieurs motifs. Les familles sans détecteur actif restent absentes.
 */
export function aggregateFamilyDiagnostics(diagnostics: SkillDiagnostic[], perGame: GameThemeCounts[]): FamilyRow[] {
  return skillFamilies.map((family): FamilyRow => {
    const themes = diagnostics
      .filter((item) => item.themeId !== 'hanging-piece' && getSkillTheme(item.themeId)?.family === family.id && item.opportunities > 0)
      .map((item) => ({ id: item.themeId, found: item.found, missed: item.missed }))
    const ids = new Set(themes.map((theme) => theme.id))
    const gamesWithOpportunities = perGame.filter((game) =>
      [...Object.entries(game.found), ...Object.entries(game.missed)]
        .some(([id, count]) => Boolean(count) && ids.has(id as DiagnosticThemeId)),
    ).length
    const found = themes.reduce((sum, theme) => sum + theme.found, 0)
    const missed = themes.reduce((sum, theme) => sum + theme.missed, 0)
    return { id: family.id, found, missed, opportunities: found + missed, gamesWithOpportunities, themes }
  }).filter((family) => family.opportunities > 0)
}

export const SITUATIONS: [key: string, group: GroupKey][] = [
  ['pawnEnd', 'endgame'], ['rookEnd', 'endgame'], ['minorEnd', 'endgame'], ['queenEnd', 'endgame'],
  ['quiet', 'toFind'], ['capture', 'toFind'], ['check', 'toFind'],
  ['inCheck', 'position'], ['myPasser', 'position'], ['theirPasser', 'position'],
  ['ahead', 'position'], ['even', 'position'], ['behind', 'position'],
]

type PlayedMove = MoveRecord & { color: 'white' | 'black' }

/** Situations présentes avant ce coup. */
export function situationsOf(move: MoveRecord, color: 'white' | 'black'): string[] {
  if (!move.fen) return []
  const found: string[] = []
  const placement = move.fen.split(' ')[0]
  const pieces = placement.replace(/[^a-z]/gi, '').toLowerCase().replace(/[kp]/g, '')
  if (pieces === '') found.push('pawnEnd')
  else if (/^r+$/.test(pieces)) found.push('rookEnd')
  else if (/^[bn]+$/.test(pieces)) found.push('minorEnd')
  else if (/^q+$/.test(pieces)) found.push('queenEnd')

  // Pion à deux cases ou moins de la promotion (6e ou 7e rangée de son camp).
  const rows = placement.split('/')
  const whitePawnFar = `${rows[1]}${rows[2]}`.includes('P')
  const blackPawnFar = `${rows[5]}${rows[6]}`.includes('p')
  if (color === 'white' ? whitePawnFar : blackPawnFar) found.push('myPasser')
  if (color === 'white' ? blackPawnFar : whitePawnFar) found.push('theirPasser')

  const chances = winPercent(color === 'white' ? move.beforeCp : -move.beforeCp)
  found.push(chances >= 70 ? 'ahead' : chances <= 30 ? 'behind' : 'even')

  try {
    const chess = new Chess(move.fen)
    if (chess.isCheck()) found.push('inCheck')
    if (move.bestUci) {
      const best = chess.move({ from: move.bestUci.slice(0, 2), to: move.bestUci.slice(2, 4), promotion: move.bestUci[4] })
      found.push(chess.isCheck() ? 'check' : best.captured ? 'capture' : 'quiet')
    }
  } catch {
    // Position ou coup illisible : on garde les situations déjà établies.
  }
  return found
}

interface Count { moves: number; errors: number }
const count = (): Count => ({ moves: 0, errors: 0 })
const add = (target: Count, failed: boolean) => {
  target.moves += 1
  if (failed) target.errors += 1
}
/** Part d'erreurs dans la situation, rapportée à la part habituelle (lissée pour les petits nombres). */
const relative = (part: Count, total: Count) =>
  ((part.errors + 0.5) / (part.moves + 1)) / ((total.errors + 0.5) / (total.moves + 1))

export function buildThemeBoard(games: AnalyzedGame[]): ThemeBoard {
  const byDate = games.slice().sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
  const ordered = byDate.filter((g) => (g.moves?.length ?? 0) > 0)
  // Sans les coups des deux camps, pas de référence : la partie ne compte pas dans les situations.
  const compared = byDate.filter((g) => (g.allMoves?.length ?? 0) > 0)
  const buckets = new Map(SITUATIONS.map(([key]) => [key, { mine: count(), theirs: count(), games: new Set<string>(), examples: [] as Example[] }]))
  const mine = count()
  const theirs = count()

  for (const game of compared) {
    for (const move of (game.allMoves ?? []) as PlayedMove[]) {
      if (!move.fen || !Number.isFinite(move.beforeCp) || !Number.isFinite(move.afterCp)) continue
      const own = move.color === game.color
      const sign = move.color === 'white' ? 1 : -1
      const failed = winPercent(move.beforeCp * sign) - winPercent(move.afterCp * sign) >= ERROR_DROP
      add(own ? mine : theirs, failed)
      for (const key of situationsOf(move, move.color)) {
        const bucket = buckets.get(key)!
        add(own ? bucket.mine : bucket.theirs, failed)
        if (!own) continue
        bucket.games.add(game.id)
        // Une seule position par partie, pour varier les exemples.
        if (failed && bucket.examples.length < 5 && !bucket.examples.some((e) => e.gameId === game.id)) {
          bucket.examples.push({ gameId: game.id, ply: move.ply, san: move.san, opponent: game.opponent, date: game.date })
        }
      }
    }
  }

  const usual = mine.moves ? mine.errors / mine.moves : 0
  const situations = SITUATIONS.map(([key, group]): SituationRow => {
    const bucket = buckets.get(key)!
    const { mine: part, theirs: other } = bucket
    const rate = part.moves ? part.errors / part.moves : 0
    const reference = Math.min(1, usual * relative(other, theirs))
    const enough = part.moves >= MIN_ROW_MOVES && other.moves >= MIN_ROW_MOVES
      && part.errors + other.errors >= MIN_ROW_ERRORS && bucket.games.size >= MIN_ROW_GAMES
    // Écart entre les deux « parts relatives », avec l'incertitude des deux côtés.
    const spread = Math.sqrt((1 - rate) / (part.errors + 0.5) + (1 - other.errors / Math.max(1, other.moves)) / (other.errors + 0.5))
    const z = enough ? Math.log(relative(part, mine) / relative(other, theirs)) / spread : 0
    return {
      key, group, moves: part.moves, errors: part.errors, rate, reference,
      verdict: !enough ? 'unknown' : z >= MIN_Z ? 'weak' : z <= -MIN_Z ? 'strong' : 'normal',
      excess: part.errors - reference * part.moves,
      examples: bucket.examples,
    }
  }).filter((row) => row.moves > 0)

  const diagnostics = detectSkillDiagnostics(ordered)
  const perGame = skillDiagnosticsPerGame(ordered)
  const families = aggregateFamilyDiagnostics(diagnostics, perGame)
  const motifs = diagnostics
    .filter((item) => item.themeId !== 'hanging-piece' && item.opportunities > 0)
    .map((item): MotifRow => ({
      id: item.themeId,
      found: item.found,
      missed: item.missed,
      examples: missedPositions(ordered, item.themeId).slice(0, 5),
    }))
    .sort((a, b) => b.missed - a.missed || b.found - a.found)

  return { games: compared.length, moves: mine.moves, errors: mine.errors, situations, families, motifs }
}

/** La situation où le plus d'erreurs en trop sont commises, s'il y en a une de nette. */
export function biggestLeak(board: ThemeBoard): SituationRow | null {
  return board.situations.filter((row) => row.verdict === 'weak').sort((a, b) => b.excess - a.excess)[0] ?? null
}
