import type { ErrorCategory } from '../chess/parse'

export interface MoveRecord {
  ply: number
  san: string
  beforeCp: number
  afterCp: number
}

export interface MoveError {
  ply: number
  san: string
  lossCp: number
  category: ErrorCategory
}

export interface AnalyzedGame {
  id: string
  opponent: string
  color: 'white' | 'black'
  result: 'win' | 'loss' | 'draw'
  date: string
  url: string
  timeClass: string
  myRating?: number
  oppRating?: number
  moves?: MoveRecord[]
  errors: MoveError[]
}

const STORAGE_KEY = 'tempo.games'
const MAX_GAMES = 50

export function loadGames(): AnalyzedGame[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? (JSON.parse(raw) as AnalyzedGame[]) : []
  } catch {
    return []
  }
}

export function saveGames(games: AnalyzedGame[]): void {
  try {
    const existing = loadGames().filter((g) => !games.some((n) => n.id === g.id))
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...existing, ...games].slice(-MAX_GAMES)))
  } catch {
    // storage unavailable: results stay for this session only
  }
}
