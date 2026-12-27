import type { ChessComGame } from '../chess/chesscom'

/**
 * Statistiques sans moteur, calculées sur tout l'historique. Chaque ligne porte son nombre
 * de parties : un pourcentage sur cinq parties ne veut pas dire grand-chose.
 */

export type Outcome = 'win' | 'draw' | 'loss'

export interface GameFact {
  url: string
  timeClass: string
  rated: boolean
  color: 'white' | 'black'
  outcome: Outcome
  /** Code Chess.com qui dit comment la partie s'est finie (checkmated, resigned, timeout…). */
  ending: string
  myRating?: number
  oppRating?: number
  endTime: number
  opening?: string
  /** Part du temps de départ restant après mon 20e coup (l'incrément peut la porter au-delà de 1). */
  clockAt20?: number
}

export interface Row {
  key: string
  games: number
  wins: number
  draws: number
  losses: number
  /** Points marqués (victoire 1, nulle ½) rapportés aux parties, de 0 à 1. */
  score: number
  /** Score que prévoient les classements des deux joueurs ; null s'ils sont inconnus. */
  expected: number | null
  /** Nombre de parties dont les deux classements permettent de calculer l'attendu. */
  expectedGames: number
  /** Score réel sur exactement les parties utilisées pour calculer expected. */
  ratedScore: number | null
}

export interface InstantStats {
  total: Row
  color: Row[]
  openings: { white: Row[]; black: Row[] }
  opponent: Row[]
  hour: Row[]
  weekday: Row[]
  previous: Row[]
  endings: Record<Outcome, { key: string; games: number }[]>
  clock: Record<Outcome, { games: number; share: number | null }>
}

/** En dessous, une ligne est affichée mais signalée comme peu parlante. */
export const SMALL_SAMPLE = 30
/** Écart de classement à partir duquel l'adversaire est dit plus fort ou plus faible. */
export const RATING_GAP = 100
/** Au-delà d'une heure sans jouer, on considère qu'une nouvelle session commence. */
export const SESSION_GAP = 60 * 60

const DRAWS = new Set(['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient'])

const header = (pgn: string, name: string) => pgn.match(new RegExp(`\\[${name} "([^"]*)"\\]`))?.[1]

/** « …/openings/Sicilian-Defense-Open-2...d6 » → « Sicilian Defense ». */
export function openingFamily(url: string | undefined): string | undefined {
  // « …Italian-Game...4.c3 » : ce qui suit les points de suspension est la suite de coups.
  const slug = url?.split('/openings/')[1]?.split('...')[0]
  if (!slug) return undefined
  const words: string[] = []
  for (const word of slug.split('-')) {
    if (/^\d/.test(word)) break
    words.push(word)
    if (/^(Defense|Game|Opening|Gambit|Attack|System)$/.test(word)) break
  }
  return words.join(' ') || undefined
}

function clockAt20(pgn: string, color: 'white' | 'black'): number | undefined {
  const base = Number(header(pgn, 'TimeControl')?.match(/^(\d+)(?:\+\d+)?$/)?.[1])
  if (!base) return undefined
  const clocks = [...pgn.matchAll(/\[%clk (\d+):(\d+):(\d+(?:\.\d+)?)\]/g)]
  const mine = clocks[19 * 2 + (color === 'white' ? 0 : 1)]
  return mine ? (Number(mine[1]) * 3600 + Number(mine[2]) * 60 + Number(mine[3])) / base : undefined
}

export function toFact(game: ChessComGame, pseudo: string): GameFact | null {
  const user = pseudo.trim().toLowerCase()
  const color = game.white.username.trim().toLowerCase() === user ? 'white'
    : game.black.username.trim().toLowerCase() === user ? 'black' : null
  if (!color) return null
  const me = game[color]
  const opponent = game[color === 'white' ? 'black' : 'white']
  const outcome: Outcome = me.result === 'win' ? 'win' : DRAWS.has(me.result) ? 'draw' : 'loss'
  const eco = (game as { eco?: unknown }).eco
  return {
    url: game.url,
    timeClass: game.time_class,
    rated: game.rated !== false,
    color,
    outcome,
    ending: outcome === 'win' ? opponent.result : me.result,
    myRating: me.rating,
    oppRating: opponent.rating,
    endTime: game.end_time,
    opening: openingFamily(header(game.pgn, 'ECOUrl') ?? (typeof eco === 'string' ? eco : undefined)),
    clockAt20: clockAt20(game.pgn, color),
  }
}

// Les classements fournis sont ceux d'après la partie : l'attendu est donc légèrement approché.
const expectedScore = (fact: GameFact) => fact.myRating && fact.oppRating
  ? 1 / (1 + 10 ** ((fact.oppRating - fact.myRating) / 400))
  : null

function row(key: string, facts: GameFact[]): Row {
  const wins = facts.filter((f) => f.outcome === 'win').length
  const draws = facts.filter((f) => f.outcome === 'draw').length
  const ratedFacts = facts.filter((fact) => expectedScore(fact) !== null)
  const expected = ratedFacts.map((fact) => expectedScore(fact)!)
  const ratedWins = ratedFacts.filter((fact) => fact.outcome === 'win').length
  const ratedDraws = ratedFacts.filter((fact) => fact.outcome === 'draw').length
  return {
    key,
    games: facts.length,
    wins,
    draws,
    losses: facts.length - wins - draws,
    score: facts.length ? (wins + draws / 2) / facts.length : 0,
    expected: expected.length ? expected.reduce((a, b) => a + b, 0) / expected.length : null,
    expectedGames: ratedFacts.length,
    ratedScore: ratedFacts.length ? (ratedWins + ratedDraws / 2) / ratedFacts.length : null,
  }
}

/** Lignes dans l'ordre des clés données, sans les groupes vides. */
function group(facts: GameFact[], keys: string[], keyOf: (fact: GameFact, index: number) => string | undefined): Row[] {
  const buckets = new Map<string, GameFact[]>(keys.map((key) => [key, []]))
  facts.forEach((fact, index) => {
    const key = keyOf(fact, index)
    if (key !== undefined) buckets.get(key)?.push(fact)
  })
  return keys.map((key) => row(key, buckets.get(key)!)).filter((item) => item.games > 0)
}

function openingRows(facts: GameFact[]): Row[] {
  const names = [...new Set(facts.flatMap((f) => (f.opening ? [f.opening] : [])))]
  return group(facts, names, (f) => f.opening).sort((a, b) => b.games - a.games || a.key.localeCompare(b.key)).slice(0, 8)
}

/**
 * `history` doit contenir toutes les cadences : « après une défaite » regarde la partie
 * précédente, quelle qu'elle soit. Le filtre ne porte que sur les parties comptées.
 */
export function computeInstantStats(history: GameFact[], include: (fact: GameFact) => boolean = () => true): InstantStats {
  const ordered = history.slice().sort((a, b) => a.endTime - b.endTime)
  // Les parties en différé se terminent à n'importe quel moment : elles ne font pas partie d'une session.
  const live = ordered.filter((fact) => fact.timeClass !== 'daily')
  const previousOf = new Map(live.map((fact, i) => {
    const before = live[i - 1]
    return [fact, before && fact.endTime - before.endTime <= SESSION_GAP ? before.outcome : 'start'] as const
  }))
  const facts = ordered.filter(include)

  const endings = (outcome: Outcome) => {
    const counts = new Map<string, number>()
    for (const f of facts) if (f.outcome === outcome) counts.set(f.ending, (counts.get(f.ending) ?? 0) + 1)
    return [...counts].map(([key, games]) => ({ key, games })).sort((a, b) => b.games - a.games)
  }
  const clock = (outcome: Outcome) => {
    const shares = facts.flatMap((f) => (f.outcome === outcome && f.clockAt20 !== undefined ? [f.clockAt20] : []))
    return { games: shares.length, share: shares.length ? shares.reduce((a, b) => a + b, 0) / shares.length : null }
  }

  return {
    total: row('all', facts),
    color: group(facts, ['white', 'black'], (f) => f.color),
    openings: {
      white: openingRows(facts.filter((f) => f.color === 'white')),
      black: openingRows(facts.filter((f) => f.color === 'black')),
    },
    opponent: group(facts, ['weaker', 'even', 'stronger'], (f) => {
      if (!f.myRating || !f.oppRating) return undefined
      const gap = f.oppRating - f.myRating
      return gap > RATING_GAP ? 'stronger' : gap < -RATING_GAP ? 'weaker' : 'even'
    }),
    // Heure et jour de fin de partie, dans le fuseau de l'appareil.
    hour: group(facts, ['0', '1', '2', '3'], (f) => String(Math.floor(new Date(f.endTime * 1000).getHours() / 6))),
    weekday: group(facts, ['1', '2', '3', '4', '5', '6', '0'], (f) => String(new Date(f.endTime * 1000).getDay())),
    previous: group(facts, ['start', 'win', 'draw', 'loss'], (f) => previousOf.get(f)),
    endings: { win: endings('win'), draw: endings('draw'), loss: endings('loss') },
    clock: { win: clock('win'), draw: clock('draw'), loss: clock('loss') },
  }
}
