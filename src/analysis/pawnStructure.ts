import type { AnalyzedGame } from '../data/games'

export interface PawnStructureProfile {
  sampledPositions: number
  gamesObserved: number
  gamesWithDoubledPawns: number
  gamesWithIsolatedPawns: number
  gamesWithPassedPawns: number
  averageDoubledFiles: number | null
  averageIsolatedPawns: number | null
  averagePassedPawns: number | null
}

interface PositionStructure {
  doubledFiles: number
  isolatedPawns: number
  passedPawns: number
}

/** Parse a FEN placement and describe pawn structure without judging it as good or bad. */
function inspectPawnStructure(fen: string, color: 'white' | 'black'): PositionStructure | null {
  const placement = fen.split(' ')[0]
  const rows = placement.split('/')
  if (rows.length !== 8) return null

  const pawns: { file: number; rank: number }[] = []
  const enemyPawns: { file: number; rank: number }[] = []
  for (let row = 0; row < 8; row += 1) {
    let file = 0
    for (const token of rows[row]) {
      if (/^[1-8]$/.test(token)) {
        file += Number(token)
      } else if (/^[prnbqkPRNBQK]$/.test(token)) {
        const rank = 8 - row
        if (token === (color === 'white' ? 'P' : 'p')) pawns.push({ file, rank })
        if (token === (color === 'white' ? 'p' : 'P')) enemyPawns.push({ file, rank })
        file += 1
      } else {
        return null
      }
    }
    if (file !== 8) return null
  }

  const byFile = Array.from({ length: 8 }, (_, file) => pawns.filter((pawn) => pawn.file === file))
  const doubledFiles = byFile.filter((filePawns) => filePawns.length > 1).length
  const isolatedPawns = pawns.filter((pawn) =>
    ![-1, 1].some((offset) => pawn.file + offset >= 0 && pawn.file + offset < 8 && byFile[pawn.file + offset].length > 0),
  ).length
  const passedPawns = pawns.filter((pawn) =>
    !enemyPawns.some((enemy) => {
      const sameOrAdjacentFile = Math.abs(enemy.file - pawn.file) <= 1
      const ahead = color === 'white' ? enemy.rank > pawn.rank : enemy.rank < pawn.rank
      return sameOrAdjacentFile && ahead
    }),
  ).length

  return { doubledFiles, isolatedPawns, passedPawns }
}

/**
 * Samples up to five evenly spaced positions per game. Results are descriptive
 * frequencies only: they do not claim that a structure is objectively weak.
 */
export function summarizePawnStructure(games: AnalyzedGame[]): PawnStructureProfile {
  let sampledPositions = 0
  let doubledPositions = 0
  let isolatedPositions = 0
  let passedPositions = 0
  let doubledTotal = 0
  let isolatedTotal = 0
  let passedTotal = 0
  let gamesWithDoubledPawns = 0
  let gamesWithIsolatedPawns = 0
  let gamesWithPassedPawns = 0
  let gamesObserved = 0

  for (const game of games) {
    const fens = (game.moves ?? []).map((move) => move.fen).filter((fen): fen is string => Boolean(fen))
    if (!fens.length) continue
    const sampleCount = Math.min(5, fens.length)
    const indexes = Array.from({ length: sampleCount }, (_, index) =>
      Math.round(index * (fens.length - 1) / Math.max(1, sampleCount - 1)),
    )
    const seen = new Set<string>()
    const structures = indexes
      .map((index) => fens[index])
      .filter((fen) => {
        if (seen.has(fen)) return false
        seen.add(fen)
        return true
      })
      .map((fen) => inspectPawnStructure(fen, game.color))
      .filter((item): item is PositionStructure => item !== null)
    if (!structures.length) continue

    gamesObserved += 1
    if (structures.some((item) => item.doubledFiles > 0)) gamesWithDoubledPawns += 1
    if (structures.some((item) => item.isolatedPawns > 0)) gamesWithIsolatedPawns += 1
    if (structures.some((item) => item.passedPawns > 0)) gamesWithPassedPawns += 1
    for (const item of structures) {
      sampledPositions += 1
      if (item.doubledFiles > 0) doubledPositions += 1
      if (item.isolatedPawns > 0) isolatedPositions += 1
      if (item.passedPawns > 0) passedPositions += 1
      doubledTotal += item.doubledFiles
      isolatedTotal += item.isolatedPawns
      passedTotal += item.passedPawns
    }
  }

  return {
    sampledPositions,
    gamesObserved,
    gamesWithDoubledPawns,
    gamesWithIsolatedPawns,
    gamesWithPassedPawns,
    averageDoubledFiles: sampledPositions ? doubledTotal / sampledPositions : null,
    averageIsolatedPawns: sampledPositions ? isolatedTotal / sampledPositions : null,
    averagePassedPawns: sampledPositions ? passedTotal / sampledPositions : null,
  }
}
