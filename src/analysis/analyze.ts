import { parsePgn, classifyLoss, type ParsedGame } from '../chess/parse'
import { toWhiteCp, type StockfishEngine } from '../engine/stockfish'
import type { ChessComGame } from '../chess/chesscom'
import type { AnalyzedGame, MoveError, MoveRecord } from '../data/games'

export async function analyzeGame(
  engine: StockfishEngine,
  game: ChessComGame,
  myColor: 'white' | 'black',
  onPly: (ply: number, plyCount: number) => void,
): Promise<AnalyzedGame> {
  const parsed: ParsedGame = parsePgn(game.pgn)
  const errors: MoveError[] = []
  const moves: MoveRecord[] = []
  const iAmWhite = myColor === 'white'

  for (let k = 0; k < parsed.sans.length; k++) {
    const moverIsWhite = parsed.turns[k] === 'w'
    if (moverIsWhite !== iAmWhite) continue
    onPly(k, parsed.sans.length)
    const before = toWhiteCp(await engine.evalPosition(parsed.fens[k]), parsed.turns[k])
    const after = toWhiteCp(await engine.evalPosition(parsed.fens[k + 1]), parsed.turns[k + 1])
    moves.push({ ply: k, san: parsed.sans[k], beforeCp: before, afterCp: after })
    const loss = iAmWhite ? before - after : after - before
    const category = classifyLoss(loss)
    if (category) errors.push({ ply: k, san: parsed.sans[k], lossCp: Math.round(loss), category })
  }

  const myHeader = myColor === 'white' ? 'WhiteElo' : 'BlackElo'
  const oppHeader = myColor === 'white' ? 'BlackElo' : 'WhiteElo'

  return {
    id: game.url || `${game.end_time}-${opponentOf(game, myColor)}`,
    opponent: opponentOf(game, myColor),
    color: myColor,
    result: resultOf(game, myColor),
    date: new Date(game.end_time * 1000).toISOString(),
    url: game.url,
    timeClass: game.time_class,
    myRating: toRating(parsed.headers[myHeader]),
    oppRating: toRating(parsed.headers[oppHeader]),
    moves,
    errors,
  }
}

function toRating(value: string | undefined): number | undefined {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? n : undefined
}

function opponentOf(game: ChessComGame, myColor: 'white' | 'black'): string {
  return myColor === 'white' ? game.black.username : game.white.username
}

function resultOf(game: ChessComGame, myColor: 'white' | 'black'): 'win' | 'loss' | 'draw' {
  const result = parsePgn(game.pgn).headers['Result'] ?? '*'
  if (result === '1/2-1/2') return 'draw'
  const whiteWon = result === '1-0'
  return whiteWon === (myColor === 'white') ? 'win' : 'loss'
}
