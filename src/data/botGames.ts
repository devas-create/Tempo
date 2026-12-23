import { getItem, setItemAndWait } from './storage'

export type BotGameResult = 'win' | 'loss' | 'draw'
export interface BotGameRecord {
  id: string
  createdAt: number
  playerColor: 'white' | 'black'
  difficulty: string
  personality?: string
  focus?: string
  coach?: boolean
  result: BotGameResult
  pgn: string
  moves: string[]
}

export const BOT_GAMES_KEY = 'tempo.bot-games'

export function loadBotGames(): BotGameRecord[] {
  const stored = getItem<unknown>(BOT_GAMES_KEY)
  if (!Array.isArray(stored)) return []
  return stored.filter((item): item is BotGameRecord => !!item
    && typeof item === 'object'
    && typeof item.id === 'string'
    && typeof item.createdAt === 'number'
    && (item.playerColor === 'white' || item.playerColor === 'black')
    && typeof item.difficulty === 'string'
    && (item.result === 'win' || item.result === 'loss' || item.result === 'draw')
    && typeof item.pgn === 'string'
    && Array.isArray(item.moves)
    && item.moves.every((move: unknown) => typeof move === 'string'))
}

export async function saveBotGame(record: BotGameRecord): Promise<void> {
  const existing = loadBotGames().filter((item) => item.id !== record.id)
  await setItemAndWait(BOT_GAMES_KEY, [record, ...existing].slice(0, 100))
}
