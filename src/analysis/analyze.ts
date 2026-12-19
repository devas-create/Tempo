import { Chess } from 'chess.js'
import { parsePgn, classifyDrop, type ParsedGame } from '../chess/parse'
import { winPercent } from './metrics'
import { toWhiteCp, type StockfishEngine } from '../engine/stockfish'
import type { ChessComGame } from '../chess/chesscom'
import type { AnalyzedGame, MoveError, MoveRecord } from '../data/games'

export const ANALYSIS_DEPTH = 12
// Une variante plus longue ne sert pas aux détecteurs et alourdit le stockage de chaque partie.
export const MAX_STORED_PV_PLIES = 10

export async function analyzeGame(
  engine: StockfishEngine,
  game: ChessComGame,
  myColor: 'white' | 'black',
  onPly: (ply: number, plyCount: number) => void,
): Promise<AnalyzedGame> {
  const parsed: ParsedGame = parsePgn(game.pgn)
  const iAmWhite = myColor === 'white'
  const n = parsed.fens.length

  // Chaque position n'est évaluée qu'une fois : l'après d'un coup est l'avant du suivant.
  const cps: number[] = []
  const bests: (string | undefined)[] = []
  const principalVariations: (string[] | undefined)[] = []
  const mates: (number | null)[] = []
  for (let k = 0; k < n; k++) {
    onPly(k, n - 1)
    const score = await engine.evalPosition(parsed.fens[k], ANALYSIS_DEPTH)
    cps.push(toWhiteCp(score, parsed.turns[k]))
    bests.push(score.best)
    principalVariations.push(score.pv)
    mates.push(score.mate)
  }

  const errors: MoveError[] = []
  const moves: MoveRecord[] = []
  for (let k = 0; k < parsed.sans.length; k++) {
    const moverIsWhite = parsed.turns[k] === 'w'
    if (moverIsWhite !== iAmWhite) continue
    const before = cps[k]
    const after = cps[k + 1]
    moves.push({
      ply: k,
      san: parsed.sans[k],
      beforeCp: before,
      afterCp: after,
      fen: parsed.fens[k],
      bestUci: bests[k],
      bestPv: principalVariations[k]?.slice(0, MAX_STORED_PV_PLIES),
      bestMate: mates[k],
      // Le score de la position suivante est donné pour l'adversaire : le signe s'inverse pour moi.
      afterMate: mates[k + 1] === null ? null : 0 - mates[k + 1]!,
      playedUci: playedUci(parsed.fens[k], parsed.sans[k]),
    })
    const loss = iAmWhite ? before - after : after - before
    const mine = (cp: number) => (iAmWhite ? cp : -cp)
    const category = classifyDrop(winPercent(mine(before)) - winPercent(mine(after)))
    if (category) {
      errors.push({
        ply: k,
        san: parsed.sans[k],
        lossCp: Math.round(loss),
        category,
        fen: parsed.fens[k],
        bestUci: bests[k],
        bestSan: uciToSan(parsed.fens[k], bests[k]),
        playedUci: playedUci(parsed.fens[k], parsed.sans[k]),
      })
    }
  }

  const myHeader = myColor === 'white' ? 'WhiteElo' : 'BlackElo'
  const oppHeader = myColor === 'white' ? 'BlackElo' : 'WhiteElo'

  return {
    id: game.url || `${game.end_time}-${opponentOf(game, myColor)}`,
    opponent: opponentOf(game, myColor),
    color: myColor,
    result: resultOf(parsed, myColor),
    date: new Date(game.end_time * 1000).toISOString(),
    url: game.url,
    timeClass: game.time_class,
    myRating: toRating(parsed.headers[myHeader]),
    oppRating: toRating(parsed.headers[oppHeader]),
    moves,
    errors,
    allSans: parsed.sans,
    allFens: parsed.fens,
    allCp: cps,
  }
}

export function uciToSan(fen: string, uci?: string): string | undefined {
  if (!uci) return undefined
  try {
    const c = new Chess(fen)
    return c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })?.san
  } catch {
    return undefined
  }
}

function playedUci(fen: string, san: string): string | undefined {
  try {
    const m = new Chess(fen).move(san)
    return m ? m.from + m.to + (m.promotion ?? '') : undefined
  } catch {
    return undefined
  }
}

function toRating(value: string | undefined): number | undefined {
  const x = Number(value)
  return Number.isFinite(x) && x > 0 ? x : undefined
}

function opponentOf(game: ChessComGame, myColor: 'white' | 'black'): string {
  return myColor === 'white' ? game.black.username : game.white.username
}

function resultOf(parsed: ParsedGame, myColor: 'white' | 'black'): 'win' | 'loss' | 'draw' {
  const result = parsed.headers['Result'] ?? '*'
  if (result === '1/2-1/2') return 'draw'
  const whiteWon = result === '1-0'
  return whiteWon === (myColor === 'white') ? 'win' : 'loss'
}
