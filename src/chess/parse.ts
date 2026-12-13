import { Chess } from 'chess.js'

export type ErrorCategory = 'blunder' | 'mistake' | 'inaccuracy'

export interface ParsedGame {
  fens: string[]
  turns: ('w' | 'b')[]
  sans: string[]
  headers: Record<string, string>
}

export function parsePgn(pgn: string): ParsedGame {
  const chess = new Chess()
  chess.loadPgn(pgn)
  const hist = chess.history({ verbose: true })
  const fens = [hist[0].before]
  const turns: ('w' | 'b')[] = [sideToMove(fens[0])]
  const sans: string[] = []
  for (const h of hist) {
    sans.push(h.san)
    fens.push(h.after)
    turns.push(sideToMove(h.after))
  }
  return { fens, turns, sans, headers: chess.getHeaders() }
}

function sideToMove(fen: string): 'w' | 'b' {
  return fen.split(' ')[1] === 'b' ? 'b' : 'w'
}

export function classifyLoss(lossCp: number): ErrorCategory | null {
  if (lossCp >= 200) return 'blunder'
  if (lossCp >= 100) return 'mistake'
  if (lossCp >= 50) return 'inaccuracy'
  return null
}
