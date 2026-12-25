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

export async function fetchRecentGames(
  pseudo: string,
  count: number,
  timeClass: TimeClass | TimeClass[] = 'rapid',
): Promise<ChessComGame[]> {
  const normalizedUser = pseudo.trim().toLowerCase()
  if (!normalizedUser) throw new Error('Chess.com username is required')
  if (!Number.isSafeInteger(count) || count < 1) throw new Error('Game count must be a positive integer')
  const classes = Array.isArray(timeClass) ? timeClass : [timeClass]
  if (classes.length === 0) throw new Error('At least one time class is required')

  const user = encodeURIComponent(normalizedUser)
  const archivesRes = await fetch(`https://api.chess.com/pub/player/${user}/games/archives`)
  if (!archivesRes.ok) throw new Error(`chess.com archives: HTTP ${archivesRes.status}`)
  const archivePayload: unknown = await archivesRes.json()
  const archives = archivePayload && typeof archivePayload === 'object'
    ? (archivePayload as { archives?: unknown }).archives
    : undefined
  if (!Array.isArray(archives) || !archives.every((archive) => typeof archive === 'string')) {
    throw new Error('chess.com archives: invalid response')
  }

  // Une réserve par cadence : chaque cadence demandée a droit à son quota de parties.
  const collected = new Map<string, Map<string, ChessComGame>>()
  for (const tc of classes) collected.set(tc, new Map())
  const full = () => [...collected.values()].every((bucket) => bucket.size >= count)

  for (let i = archives.length - 1; i >= 0; i--) {
    if (full()) break
    let response: Response
    try {
      response = await fetch(archives[i])
    } catch {
      continue
    }
    if (!response.ok) continue

    let monthly: unknown
    try {
      monthly = await response.json()
    } catch {
      continue
    }
    const games = monthly && typeof monthly === 'object'
      ? (monthly as { games?: unknown }).games
      : undefined
    if (!Array.isArray(games)) continue

    for (const candidate of games) {
      if (!isChessComGame(candidate) || !collected.has(candidate.time_class)) continue
      const isPlayer = candidate.white.username.trim().toLowerCase() === normalizedUser
        || candidate.black.username.trim().toLowerCase() === normalizedUser
      if (!isPlayer) continue
      collected.get(candidate.time_class)!.set(candidate.url, candidate)
    }
  }

  const all = [...collected.values()]
    .flatMap((bucket) => {
      const sorted = [...bucket.values()].sort((a, b) => a.end_time - b.end_time || a.url.localeCompare(b.url))
      return sorted.slice(-count)
    })
    .sort((a, b) => a.end_time - b.end_time || a.url.localeCompare(b.url))
  return all
}
