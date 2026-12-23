/**
 * Client public de l'API Puzzle Lichess.
 *
 * Aucun token n'est nécessaire pour ces endpoints publics.
 * Les appels sont déclenchés explicitement par l'interface (pas au chargement
 * de chaque page) afin de respecter les limites de l'API.
 */
export interface LichessPuzzle {
  id: string
  rating: number
  plays: number
  solution: string[]
  themes: string[]
}

export interface LichessPuzzleGame {
  id: string
  perf: { name: string }
  rated: boolean
  players: Array<{
    name?: string
    color: 'white' | 'black'
    rating?: number
  }>
  pgn: string
  clock?: string
}

export interface LichessPuzzleResponse {
  puzzle: LichessPuzzle
  game: LichessPuzzleGame
}

const API_BASE = 'https://lichess.org/api/puzzle'

async function requestPuzzle(path: string, signal?: AbortSignal): Promise<LichessPuzzleResponse> {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: { Accept: 'application/json' },
    signal,
  })
  if (!response.ok) {
    throw new Error(`Lichess Puzzle API: HTTP ${response.status}`)
  }
  return (await response.json()) as LichessPuzzleResponse
}

/** Récupère le puzzle du jour publié par Lichess. */
export function fetchDailyPuzzle(signal?: AbortSignal): Promise<LichessPuzzleResponse> {
  return requestPuzzle('/daily', signal)
}

/** Récupère un puzzle aléatoire depuis la bibliothèque publique Lichess. */
export function fetchRandomPuzzle(signal?: AbortSignal): Promise<LichessPuzzleResponse> {
  return requestPuzzle('', signal)
}
