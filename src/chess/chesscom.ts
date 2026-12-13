export interface ChessComGame {
  url: string
  pgn: string
  end_time: number
  time_class: string
  white: { username: string; result: string }
  black: { username: string; result: string }
}

export async function fetchRecentGames(pseudo: string, count: number): Promise<ChessComGame[]> {
  const user = encodeURIComponent(pseudo.trim().toLowerCase())
  const archivesRes = await fetch(`https://api.chess.com/pub/player/${user}/games/archives`)
  if (!archivesRes.ok) throw new Error(`chess.com archives: HTTP ${archivesRes.status}`)
  const archives: string[] = (await archivesRes.json()).archives ?? []
  const collected: ChessComGame[] = []
  for (let i = archives.length - 1; i >= 0 && collected.length < count; i--) {
    const res = await fetch(archives[i])
    if (!res.ok) continue
    const monthly = await res.json()
    collected.unshift(...((monthly.games ?? []) as ChessComGame[]))
  }
  return collected.slice(-count)
}
