import { isMonthSettled, monthCache, type MonthCache } from '../data/monthCache'

export interface ChessComProfile {
  avatar?: string
  name?: string
  rapid?: number
  blitz?: number
  bullet?: number
  tactics?: number
}

export interface ChessComGame {
  url: string
  pgn: string
  end_time: number
  time_class: string
  /** « chess » pour les échecs standard ; sinon une variante. */
  rules?: string
  rated?: boolean
  white: { username: string; result: string; rating?: number }
  black: { username: string; result: string; rating?: number }
}

export type TimeClass = 'rapid' | 'blitz' | 'bullet'

export async function fetchProfile(pseudo: string): Promise<ChessComProfile> {
  const user = encodeURIComponent(pseudo.trim().toLowerCase())
  const profile: ChessComProfile = {}
  try {
    const res = await fetch(`https://api.chess.com/pub/player/${user}`)
    if (res.ok) {
      const data = await res.json()
      profile.avatar = data.avatar
      profile.name = data.name
    }
  } catch {
    // profile details are optional
  }
  try {
    const res = await fetch(`https://api.chess.com/pub/player/${user}/stats`)
    if (res.ok) {
      const s = await res.json()
      profile.rapid = s.chess_rapid?.last?.rating
      profile.blitz = s.chess_blitz?.last?.rating
      profile.bullet = s.chess_bullet?.last?.rating
      profile.tactics = s.tactics?.highest?.rating
    }
  } catch {
    // stats are optional
  }
  return profile
}

function isChessComGame(value: unknown): value is ChessComGame {
  if (!value || typeof value !== 'object') return false
  const game = value as Partial<ChessComGame>
  const player = (item: unknown): boolean => !!item
    && typeof item === 'object'
    && typeof (item as { username?: unknown }).username === 'string'
    && typeof (item as { result?: unknown }).result === 'string'
  return typeof game.url === 'string'
    && game.url.length > 0
    && typeof game.pgn === 'string'
    && game.pgn.trim().length > 0
    && typeof game.end_time === 'number'
    && Number.isFinite(game.end_time)
    && typeof game.time_class === 'string'
    && player(game.white)
    && player(game.black)
}

/** Les variantes (960, etc.) et les parties lancées d'une position imposée fausseraient les statistiques. */
function isStandardGame(game: ChessComGame): boolean {
  return (game.rules ?? 'chess') === 'chess' && !game.pgn.includes('[SetUp "1"]')
}

export interface FetchOptions {
  cache?: MonthCache
  /** Attente avant les deux nouvelles tentatives, en millisecondes. */
  retryDelayMs?: number
  /** Ne consulte que les mois les plus récents. */
  maxMonths?: number
  /** Mois qui n'ont pas pu être téléchargés : les résultats sont alors incomplets. */
  onMissing?: (months: string[]) => void
  onProgress?: (done: number, total: number) => void
}

/** Coupure réseau, limite de débit et erreur serveur sont souvent passagères : trois essais. */
async function fetchWithRetry(url: string, delayMs: number): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url)
      if (attempt === 3 || (response.status !== 429 && !(response.status >= 500))) return response
    } catch (error) {
      if (attempt === 3) throw error
    }
    await new Promise((resolve) => setTimeout(resolve, delayMs * attempt))
  }
}

async function fetchArchives(user: string, delayMs: number): Promise<string[]> {
  const response = await fetchWithRetry(`https://api.chess.com/pub/player/${user}/games/archives`, delayMs)
  if (!response.ok) throw new Error(`chess.com archives: HTTP ${response.status}`)
  const payload: unknown = await response.json()
  const archives = payload && typeof payload === 'object'
    ? (payload as { archives?: unknown }).archives
    : undefined
  if (!Array.isArray(archives) || !archives.every((archive) => typeof archive === 'string')) {
    throw new Error('chess.com archives: invalid response')
  }
  return archives
}

/**
 * Parties standard du joueur pour un mois. `complete: false` signale un téléchargement
 * raté ; on rend alors la dernière copie connue, s'il y en a une.
 */
async function fetchMonth(
  url: string,
  normalizedUser: string,
  cache: MonthCache,
  delayMs: number,
): Promise<{ games: ChessComGame[]; complete: boolean }> {
  const cached = await cache.get(url)
  if (cached && isMonthSettled(url, cached.fetchedAt)) return { games: cached.games, complete: true }
  try {
    const response = await fetchWithRetry(url, delayMs)
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const payload: unknown = await response.json()
    const list = payload && typeof payload === 'object' ? (payload as { games?: unknown }).games : undefined
    if (!Array.isArray(list)) throw new Error('invalid month')
    const games = list.filter((candidate): candidate is ChessComGame => isChessComGame(candidate)
      && isStandardGame(candidate)
      && (candidate.white.username.trim().toLowerCase() === normalizedUser
        || candidate.black.username.trim().toLowerCase() === normalizedUser))
    await cache.put({ url, fetchedAt: Date.now(), games })
    return { games, complete: true }
  } catch {
    return { games: cached?.games ?? [], complete: false }
  }
}

const chronological = (a: ChessComGame, b: ChessComGame) => a.end_time - b.end_time || a.url.localeCompare(b.url)
const monthLabel = (url: string) => url.split('/').slice(-2).join('/')

function normalizeUser(pseudo: string): string {
  const user = pseudo.trim().toLowerCase()
  if (!user) throw new Error('Chess.com username is required')
  return user
}

export async function fetchRecentGames(
  pseudo: string,
  count: number,
  timeClass: TimeClass | TimeClass[] = 'rapid',
  options: FetchOptions = {},
): Promise<ChessComGame[]> {
  const normalizedUser = normalizeUser(pseudo)
  if (!Number.isSafeInteger(count) || count < 1) throw new Error('Game count must be a positive integer')
  const classes = Array.isArray(timeClass) ? timeClass : [timeClass]
  if (classes.length === 0) throw new Error('At least one time class is required')

  const { cache = monthCache, retryDelayMs = 500, maxMonths = Infinity } = options
  const archives = await fetchArchives(encodeURIComponent(normalizedUser), retryDelayMs)

  // Une réserve par cadence : chaque cadence demandée a droit à son quota de parties.
  const collected = new Map<string, Map<string, ChessComGame>>()
  for (const tc of classes) collected.set(tc, new Map())
  const full = () => [...collected.values()].every((bucket) => bucket.size >= count)

  const missing: string[] = []
  const oldest = Math.max(0, archives.length - maxMonths)
  for (let i = archives.length - 1; i >= oldest; i--) {
    if (full()) break
    const month = await fetchMonth(archives[i], normalizedUser, cache, retryDelayMs)
    if (!month.complete) missing.push(monthLabel(archives[i]))
    for (const game of month.games) collected.get(game.time_class)?.set(game.url, game)
  }
  options.onMissing?.(missing)

  return [...collected.values()]
    .flatMap((bucket) => [...bucket.values()].sort(chronological).slice(-count))
    .sort(chronological)
}

export interface GameHistory {
  /** Toutes les parties standard, de la plus ancienne à la plus récente. */
  games: ChessComGame[]
  missing: string[]
}

/** Tout l'historique du joueur. Les mois terminés déjà en cache ne sont pas retéléchargés. */
export async function fetchHistory(pseudo: string, options: FetchOptions = {}): Promise<GameHistory> {
  const normalizedUser = normalizeUser(pseudo)
  const { cache = monthCache, retryDelayMs = 500 } = options
  const archives = await fetchArchives(encodeURIComponent(normalizedUser), retryDelayMs)
  const games = new Map<string, ChessComGame>()
  const missing: string[] = []
  // En série : l'API Chess.com peut refuser les requêtes parallèles.
  for (const [index, url] of archives.entries()) {
    const month = await fetchMonth(url, normalizedUser, cache, retryDelayMs)
    if (!month.complete) missing.push(monthLabel(url))
    for (const game of month.games) games.set(game.url, game)
    options.onProgress?.(index + 1, archives.length)
  }
  return { games: [...games.values()].sort(chronological), missing }
}
