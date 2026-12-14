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

export async function fetchRecentGames(
  pseudo: string,
  count: number,
  timeClass: TimeClass = 'rapid',
): Promise<ChessComGame[]> {
  const user = encodeURIComponent(pseudo.trim().toLowerCase())
  const archivesRes = await fetch(`https://api.chess.com/pub/player/${user}/games/archives`)
  if (!archivesRes.ok) throw new Error(`chess.com archives: HTTP ${archivesRes.status}`)
  const archives: string[] = (await archivesRes.json()).archives ?? []
  const collected: ChessComGame[] = []

  for (let i = archives.length - 1; i >= 0 && collected.length < count; i--) {
    const res = await fetch(archives[i])
    if (!res.ok) continue
    const monthly = await res.json()
    const matching = ((monthly.games ?? []) as ChessComGame[])
      .filter((game) => game.time_class === timeClass)
      .sort((a, b) => a.end_time - b.end_time)
    collected.unshift(...matching)
  }

  return collected.slice(-count)
}
