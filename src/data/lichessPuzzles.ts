import { Chess } from 'chess.js'
import type { PuzzleDifficulty } from '../analysis/puzzleSelection'

export interface LichessPuzzle {
  id: string
  rating: number
  themes: string[]
  /** Position où le joueur doit trouver `solution[0]`. */
  fen: string
  /** Coups UCI : le joueur, l'adversaire, le joueur… */
  solution: string[]
  /** Coup adverse qui amène à la position de départ (flèche « coup précédent », comme sur Lichess). */
  lastMove?: { from: string; to: string }
}

export type PuzzleErrorCode = 'network' | 'rate-limit' | 'http' | 'invalid' | 'repeated'

export class PuzzleError extends Error {
  code: PuzzleErrorCode
  constructor(code: PuzzleErrorCode, message: string) {
    super(message)
    this.code = code
  }
}

/** Transforme le PGN d'une réponse Lichess (coups SAN, avec ou sans numéros) en liste de coups. */
function sanTokens(pgn: string): string[] {
  return pgn
    .replace(/\{[^}]*\}/g, ' ')
    .split(/\s+/)
    .map((token) => token.replace(/^\d+\.(\.\.)?/, ''))
    .filter((token) => token && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(token))
}

function playsLegally(fen: string, solution: string[]): boolean {
  try {
    const chess = new Chess(fen)
    for (const uci of solution) {
      if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) return false
      chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
    }
    return true
  } catch {
    return false
  }
}

/**
 * Lit une réponse de `/api/puzzle/next` et retrouve la position de départ du problème.
 * Le point de départ exact dans la partie n'étant pas déduit d'une seule règle, on essaie les coupes
 * plausibles et on garde la première où TOUTE la solution est jouable : une mauvaise coupe est rejetée.
 */
export function parsePuzzle(json: unknown): LichessPuzzle | null {
  if (!json || typeof json !== 'object') return null
  const { game, puzzle } = json as { game?: { pgn?: unknown }; puzzle?: Record<string, unknown> }
  if (!game || typeof game.pgn !== 'string' || !puzzle) return null
  const { id, rating, solution, themes, initialPly } = puzzle
  if (typeof id !== 'string' || typeof rating !== 'number') return null
  if (!Array.isArray(solution) || solution.length === 0 || !solution.every((move) => typeof move === 'string')) return null
  const moves = sanTokens(game.pgn)
  const ply = typeof initialPly === 'number' && Number.isInteger(initialPly) && initialPly >= 0 ? initialPly : moves.length
  const cuts = [...new Set([ply + 1, moves.length, ply, ply + 2])].filter((cut) => cut > 0 && cut <= moves.length)

  for (const cut of cuts) {
    try {
      const chess = new Chess()
      for (const san of moves.slice(0, cut)) chess.move(san)
      const fen = chess.fen()
      if (playsLegally(fen, solution as string[])) {
        const history = chess.history({ verbose: true })
        const setup = history[history.length - 1]
        return {
          id,
          rating,
          themes: Array.isArray(themes) ? themes.filter((theme): theme is string => typeof theme === 'string') : [],
          fen,
          solution: solution as string[],
          lastMove: setup ? { from: setup.from, to: setup.to } : undefined,
        }
      }
    } catch {
      // Un PGN illisible pour cette coupe : on essaie la suivante.
    }
  }
  return null
}

export async function fetchNextPuzzle(
  angle: string,
  difficulty: PuzzleDifficulty,
  signal?: AbortSignal,
): Promise<LichessPuzzle> {
  let response: Response
  try {
    response = await fetch(
      `https://lichess.org/api/puzzle/next?angle=${encodeURIComponent(angle)}&difficulty=${difficulty}`,
      { headers: { Accept: 'application/json' }, signal },
    )
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new PuzzleError('network', 'Lichess est injoignable')
  }
  if (response.status === 429) throw new PuzzleError('rate-limit', 'Trop de demandes')
  if (!response.ok) throw new PuzzleError('http', `Lichess a répondu ${response.status}`)
  let body: unknown
  try {
    body = await response.json()
  } catch {
    throw new PuzzleError('invalid', 'Réponse illisible')
  }
  const puzzle = parsePuzzle(body)
  if (!puzzle) throw new PuzzleError('invalid', 'Problème illisible')
  return puzzle
}


/** Récupère un problème qui n'a pas déjà été enregistré par le joueur. */
export async function fetchNextUnseenPuzzle(
  angle: string,
  difficulty: PuzzleDifficulty,
  seenIds: ReadonlySet<string>,
  signal?: AbortSignal,
  maxFetches = 3,
): Promise<LichessPuzzle> {
  for (let attempt = 0; attempt < maxFetches; attempt += 1) {
    const puzzle = await fetchNextPuzzle(angle, difficulty, signal)
    if (!seenIds.has(puzzle.id)) return puzzle
  }
  throw new PuzzleError('repeated', 'Lichess n’a proposé que des problèmes déjà résolus')
}
