import { Chess, type Move } from 'chess.js'

/**
 * Une explication n'affirme une conséquence (perte de matériel, fourchette payante, mat)
 * que si la variante du moteur la montre. Reconnaître un motif sur l'échiquier ne prouve
 * pas qu'il marche : mesuré sur 20 parties, la plupart de ces alertes ne menaient à rien.
 */

const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }
const MAX_PLIES = 8

export interface LineOutcome {
  /** Matériel gagné (positif) ou perdu par `me`, mesuré une fois les échanges terminés. */
  gain: number
  /** Camp qui subit le mat au bout de la variante. */
  mated: 'w' | 'b' | null
  moves: Move[]
}

const balance = (chess: Chess, me: 'w' | 'b') =>
  chess.board().flat().reduce((total, cell) => (cell ? total + (cell.color === me ? 1 : -1) * VALUE[cell.type] : total), 0)

export function followLine(fen: string, pv: string[] | undefined, me: 'w' | 'b'): LineOutcome {
  const outcome: LineOutcome = { gain: 0, mated: null, moves: [] }
  let chess: Chess
  try { chess = new Chess(fen) } catch { return outcome }
  const start = balance(chess, me)
  const line = pv ?? []
  for (let i = 0; i < line.length && i < MAX_PLIES + 2; i++) {
    let move: Move
    try {
      move = chess.move({ from: line[i].slice(0, 2), to: line[i].slice(2, 4), promotion: line[i][4] })
    } catch {
      break
    }
    outcome.moves.push(move)
    // Au milieu d'un échange ou sous échec, le bilan matériel ne veut encore rien dire.
    const next = line[i + 1]
    const nextCaptures = Boolean(next && chess.get(next.slice(2, 4) as Move['to']))
    // Une variante qui s'arrête sur mon échec (fin d'un puzzle) n'aura pas d'autre position à juger.
    if (!nextCaptures && (!chess.isCheck() || (!next && move.color === me))) outcome.gain = balance(chess, me) - start
    if (chess.isCheckmate()) { outcome.mated = chess.turn(); break }
    if (i >= MAX_PLIES - 1 && !nextCaptures) break
  }
  return outcome
}
