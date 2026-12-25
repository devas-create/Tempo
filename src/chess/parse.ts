import { Chess } from 'chess.js'

export type ErrorCategory = 'blunder' | 'mistake' | 'inaccuracy'

export interface ParsedGame {
  fens: string[]
  turns: ('w' | 'b')[]
  sans: string[]
  headers: Record<string, string>
  /** Temps de départ en secondes, et pendule restante après chaque demi-coup (commentaires %clk). */
  baseSeconds?: number
  increment: number
  clocks: (number | undefined)[]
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
  const headers = chess.getHeaders()
  const comments = new Map(chess.getComments().map((c) => [c.fen, c.comment]))
  const clocks = hist.map((h) => parseClock(comments.get(h.after)))
  // « 600 » ou « 600+5 » ; les parties par correspondance (« 1/86400 ») sont ignorées.
  const control = headers.TimeControl?.match(/^(\d+)(?:\+(\d+))?$/)
  return {
    fens, turns, sans, headers, clocks,
    baseSeconds: control ? Number(control[1]) : undefined,
    increment: Number(control?.[2] ?? 0),
  }
}

function parseClock(comment: string | undefined): number | undefined {
  const m = comment?.match(/\[%clk (\d+):(\d+):(\d+(?:\.\d+)?)\]/)
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : undefined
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

// Classement par baisse de chances de gain (en points de %), plus juste que les centipions
// quand la position est déjà gagnée ou perdue.
export function classifyDrop(dropWinPct: number): ErrorCategory | null {
  if (dropWinPct >= 30) return 'blunder'
  if (dropWinPct >= 20) return 'mistake'
  if (dropWinPct >= 10) return 'inaccuracy'
  return null
}
