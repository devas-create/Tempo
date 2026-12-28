import { Chess } from 'chess.js'
import type { AnalyzedGame, MoveRecord } from '../data/games'

/** Nombre de demi-coups communs utilisés pour identifier une ligne de répertoire. */
export const REPERTOIRE_LINE_PLIES = 6
export const REPERTOIRE_MIN_GAMES = 2

export interface RepertoireLine {
  key: string
  color: 'white' | 'black'
  sans: string[]
  games: number
  wins: number
  draws: number
  losses: number
  fen: string
  bestSan: string
  bestUci: string
  playedSan: string
  playedUci: string
  opponent: string
  sourceGameId: string
  sourcePly: number
  loss: number
}

const gameSans = (game: AnalyzedGame): string[] => {
  if (game.allSans?.length) return game.allSans
  return (game.moves ?? []).map((move) => move.san)
}

function moveFromUci(fen: string, uci: string) {
  try {
    return new Chess(fen).move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci[4],
    })
  } catch {
    return undefined
  }
}

function playedUciOf(fen: string, san: string, known?: string): string | undefined {
  if (known) return known
  try {
    const move = new Chess(fen).move(san)
    return move ? move.from + move.to + (move.promotion ?? '') : undefined
  } catch {
    return undefined
  }
}

function divergenceMove(game: AnalyzedGame): MoveRecord | undefined {
  return (game.moves ?? []).find((move) =>
    move.ply >= REPERTOIRE_LINE_PLIES && !!move.fen && !!move.bestUci,
  )
}

function playerLoss(game: AnalyzedGame, move: MoveRecord): number {
  const before = game.color === 'white' ? move.beforeCp : -move.beforeCp
  const after = game.color === 'white' ? move.afterCp : -move.afterCp
  return Math.max(0, before - after)
}

/**
 * Construit les branches réellement jouées après un préfixe commun.
 * Chaque réponse du joueur devient une branche distincte ; les statistiques
 * ne mélangent donc plus des coups différents issus de la même position.
 */
export function buildRepertoire(games: AnalyzedGame[]): RepertoireLine[] {
  const groups = new Map<string, {
    color: 'white' | 'black'
    sans: string[]
    games: Array<{ game: AnalyzedGame; move: MoveRecord; playedUci: string; bestSan: string; loss: number }>
  }>()

  for (const game of games) {
    const sans = gameSans(game)
    if (sans.length <= REPERTOIRE_LINE_PLIES) continue
    const prefix = sans.slice(0, REPERTOIRE_LINE_PLIES)
    const move = divergenceMove(game)
    if (!move?.fen || !move.bestUci) continue

    const playedUci = playedUciOf(move.fen, move.san, move.playedUci)
    const best = moveFromUci(move.fen, move.bestUci)
    if (!playedUci || !best) continue

    // La position est identique grâce au préfixe ; l'UCI distingue les branches.
    const key = `${game.color}|${prefix.join(' ')}|${playedUci}`
    const candidate = { game, move, playedUci, bestSan: best.san, loss: playerLoss(game, move) }
    const group = groups.get(key)
    if (group) group.games.push(candidate)
    else groups.set(key, { color: game.color, sans: prefix, games: [candidate] })
  }

  const lines: RepertoireLine[] = []
  for (const [key, group] of groups) {
    if (group.games.length < REPERTOIRE_MIN_GAMES) continue
    const representative = group.games.reduce((worst, item) => item.loss > worst.loss ? item : worst)
    const { game, move, playedUci, bestSan, loss } = representative
    lines.push({
      key,
      color: group.color,
      sans: group.sans,
      games: group.games.length,
      wins: group.games.filter((item) => item.game.result === 'win').length,
      draws: group.games.filter((item) => item.game.result === 'draw').length,
      losses: group.games.filter((item) => item.game.result === 'loss').length,
      fen: move.fen!,
      bestSan,
      bestUci: move.bestUci!,
      playedSan: move.san,
      playedUci,
      opponent: game.opponent,
      sourceGameId: game.id,
      sourcePly: move.ply,
      loss,
    })
  }

  return lines.sort((a, b) => b.games - a.games || a.key.localeCompare(b.key))
}
