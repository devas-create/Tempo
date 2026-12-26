import { Chess } from 'chess.js'
import type { AnalyzedGame } from '../data/games'

/**
 * Répertoire personnel : les lignes d'ouverture que le joueur rejoue vraiment.
 * Une ligne est identifiée par la couleur du joueur et le préfixe SAN commun
 * (6 demi-coups) ; elle n'existe que si au moins 2 parties la partagent.
 * La fiche de révision est la position de divergence : le premier coup du
 * joueur après le préfixe, avec le meilleur coup Stockfish de la partie source.
 */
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

export function buildRepertoire(games: AnalyzedGame[]): RepertoireLine[] {
  const groups = new Map<string, { color: 'white' | 'black'; sans: string[]; games: AnalyzedGame[] }>()
  for (const game of games) {
    const sans = gameSans(game)
    if (sans.length <= REPERTOIRE_LINE_PLIES) continue
    const prefix = sans.slice(0, REPERTOIRE_LINE_PLIES)
    const key = `${game.color}|${prefix.join(' ')}`
    const group = groups.get(key)
    if (group) group.games.push(game)
    else groups.set(key, { color: game.color, sans: prefix, games: [game] })
  }

  const lines: RepertoireLine[] = []
  for (const [key, group] of groups) {
    if (group.games.length < REPERTOIRE_MIN_GAMES) continue
    for (const game of group.games) {
      const move = (game.moves ?? []).find((item) => item.ply >= REPERTOIRE_LINE_PLIES && item.fen && item.bestUci)
      if (!move?.fen || !move.bestUci) continue
      const best = moveFromUci(move.fen, move.bestUci)
      if (!best) continue
      const playedUci = playedUciOf(move.fen, move.san, move.playedUci)
      if (!playedUci) continue
      const playerBefore = game.color === 'white' ? move.beforeCp : -move.beforeCp
      const playerAfter = game.color === 'white' ? move.afterCp : -move.afterCp
      lines.push({
        key,
        color: group.color,
        sans: group.sans,
        games: group.games.length,
        wins: group.games.filter((item) => item.result === 'win').length,
        draws: group.games.filter((item) => item.result === 'draw').length,
        losses: group.games.filter((item) => item.result === 'loss').length,
        fen: move.fen,
        bestSan: best.san,
        bestUci: move.bestUci,
        playedSan: move.san,
        playedUci,
        opponent: game.opponent,
        sourceGameId: game.id,
        sourcePly: move.ply,
        loss: Math.max(0, playerBefore - playerAfter),
      })
      break
    }
  }

  return lines.sort((a, b) => b.games - a.games || a.key.localeCompare(b.key))
}
