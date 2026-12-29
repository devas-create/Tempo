import { Chess } from 'chess.js'
import { parsePgn, type ParsedGame } from '../chess/parse'
import { toWhiteCp, type StockfishEngine } from '../engine/stockfish'
import type { ChessComGame } from '../chess/chesscom'
import type { AnalysisProfile, AnalyzedGame, AnalyzedPly, MoveError, MoveRecord } from '../data/games'
import { buildMoveReviews, type MovePositionAnalysis } from './moveReview'
import { winPercent } from './winPercent'

type MoveReview = ReturnType<typeof buildMoveReviews>[number]
import { findCalmMoveSet, isCalmPosition } from './calmPositions'

export const ANALYSIS_DEPTH = 12
// Une variante plus longue ne sert pas aux détecteurs et alourdit le stockage de chaque partie.
export const MAX_STORED_PV_PLIES = 10

// Les moments clés (gaffes et erreurs du joueur) sont ré-analysés plus profondément :
// la profondeur 12 repère les grosses erreurs, la profondeur 18 qualifie ce qu'il
// fallait jouer (meilleur coup, variante, mat forcé) sans ralentir tout l'import.
export const DEEP_ANALYSIS_DEPTH = 18
/** Nombre maximal de moments ré-analysés par partie : borne le temps d'import. */
export const DEEP_MAX_PLIES = 6
/** Seuil de moments clés : les gaffes et erreurs (≥ 20 points de chances de gain perdus). */
export const DEEP_MIN_DROP_WP = 20
export const ANALYSIS_SKILL_LEVEL = 20
export const ANALYSIS_MULTIPV = 1
// Sur les moments clés, deux lignes disent si un seul coup marchait ou si plusieurs se valaient.
export const DEEP_MULTIPV = 2
/** Small, bounded second pass for positions with several plausible quiet moves. */
export const CALM_ANALYSIS_DEPTH = 16
export const CALM_MULTIPV = 3
export const CALM_MAX_POSITIONS = 2
export const CALM_MAX_GAP_CP = 30

/** Version explicite des paramètres qui influencent les évaluations enregistrées. */
export const ANALYSIS_PROFILE: AnalysisProfile = {
  id: 'tempo-v3',
  baseDepth: ANALYSIS_DEPTH,
  deepDepth: DEEP_ANALYSIS_DEPTH,
  skillLevel: ANALYSIS_SKILL_LEVEL,
  multiPv: ANALYSIS_MULTIPV,
  deepMaxPositions: DEEP_MAX_PLIES,
  deepMinDropWinPct: DEEP_MIN_DROP_WP,
  calmDepth: CALM_ANALYSIS_DEPTH,
  calmMultiPv: CALM_MULTIPV,
  calmMaxPositions: CALM_MAX_POSITIONS,
}

// La profondeur 12 sous-estime des erreurs sérieuses : mesuré sur 20 parties, 11 sur 30
// n'apparaissaient que comme imprécisions, donc jamais ré-analysées. Un second passage,
// en arrière-plan, reprend tous les coups un peu suspects à profondeur 18.
export const REFINE_MIN_DROP_WP = 7
/** Garde-fou de durée, par camp ; en pratique un camp a une dizaine de coups suspects. */
export const REFINE_MAX_PLIES = 40

export const REFINED_PROFILE: AnalysisProfile = {
  ...ANALYSIS_PROFILE,
  id: 'tempo-v5',
  deepMinDropWinPct: REFINE_MIN_DROP_WP,
  deepMaxPositions: REFINE_MAX_PLIES,
}

/** Ancien affinage (tes coups seulement) : à compléter pour les coups adverses. */
const PLAYER_ONLY_REFINE_ID = 'tempo-v4'

/** Affinée pour les deux camps : la seule base qui permet de te comparer à tes adversaires. */
export function isRefinedBothSides(game: AnalyzedGame): boolean {
  return game.analysisProfile?.id === REFINED_PROFILE.id && Boolean(game.allMoves?.length)
}

/** Tes coups douteux ont été revérifiés en profondeur : deux périodes ainsi analysées sont comparables. */
export function isPlayerVerified(game: AnalyzedGame): boolean {
  return (game.analysisProfile?.id === REFINED_PROFILE.id || game.analysisProfile?.id === PLAYER_ONLY_REFINE_ID)
    && Boolean(game.allMoves?.length)
}

/** Analyse rapide terminée, mais pas encore affinée pour les deux camps. */
export function needsRefine(game: AnalyzedGame): boolean {
  return (game.analysisProfile?.id === ANALYSIS_PROFILE.id || game.analysisProfile?.id === PLAYER_ONLY_REFINE_ID)
    && Boolean(game.allMoves?.length && game.allSans?.length && game.allFens?.length && game.allCp?.length)
}

/**
 * Second passage sur une partie enregistrée. Lève si le moteur échoue : la partie reste
 * alors « à affiner » au lieu d'être marquée à tort comme affinée.
 */
export async function refineGame(engine: StockfishEngine, game: AnalyzedGame): Promise<AnalyzedGame> {
  const { allSans: sans, allFens: fens, allCp: cps } = game
  const stored = game.allMoves as (AnalyzedPly & { beforeDepth?: number; afterDepth?: number })[] | undefined
  if (!sans || !fens || !cps || !stored || stored.length !== sans.length || cps.length !== fens.length) {
    throw new Error('incomplete stored analysis')
  }
  const turnOf = (index: number) => fens[index].split(' ')[1] as 'w' | 'b'
  const positions: MovePositionAnalysis[] = fens.map((_, index) => {
    const move = stored[index]
    const previous = stored[index - 1]
    return {
      cp: cps[index],
      turn: turnOf(index),
      best: move?.bestUci,
      pv: move?.bestPv,
      mate: move ? move.bestMate : previous?.afterMate == null ? null : -previous.afterMate,
      depth: move ? move.beforeDepth : previous?.afterDepth,
    }
  })

  // Les deux camps : vérifier tes erreurs sans vérifier celles d'en face fausserait la comparaison.
  const targets = (['white', 'black'] as const).flatMap((color) => stored
    .filter((move) => move.color === color && move.dropWinPct >= REFINE_MIN_DROP_WP
      && !((move.beforeDepth ?? 0) >= DEEP_ANALYSIS_DEPTH && (move.afterDepth ?? 0) >= DEEP_ANALYSIS_DEPTH))
    .sort((a, b) => b.dropWinPct - a.dropWinPct)
    .slice(0, REFINE_MAX_PLIES))

  // Deux coups voisins partagent une position : chacune n'est calculée qu'une fois.
  const played = new Set(targets.map((target) => target.ply))
  const shallow = [...new Set(targets.flatMap((target) => [target.ply, target.ply + 1]))]
    .filter((index) => (positions[index].depth ?? 0) < DEEP_ANALYSIS_DEPTH)
    .sort((a, b) => a - b)
  const seconds = new Map<number, { secondUci: string; secondGapWp: number }>()
  for (const index of shallow) {
    const score = await engine.evalPosition(fens[index], DEEP_ANALYSIS_DEPTH, ANALYSIS_SKILL_LEVEL, played.has(index) ? DEEP_MULTIPV : ANALYSIS_MULTIPV)
    positions[index] = {
      cp: toWhiteCp(score, turnOf(index)), turn: turnOf(index), best: score.best, pv: score.pv, mate: score.mate, depth: score.depth,
    }
    const second = played.has(index) ? secondLineOf(score) : null
    if (second) seconds.set(index, second)
  }
  // Jouer le coup que le moteur recommande n'est jamais une erreur : l'écart vient de la profondeur.
  // Appliqué une fois toutes les positions calculées, dans l'ordre de la partie.
  for (const target of [...targets].sort((a, b) => a.ply - b.ply)) {
    const before = positions[target.ply]
    if (before.best && before.best === target.playedUci) positions[target.ply + 1].cp = before.cp
  }

  const allMoves = buildMoveReviews(sans, fens, positions, MAX_STORED_PV_PLIES)
  const previous = new Map((game.moves ?? []).map((move) => [move.ply, move]))
  const refined = new Set(shallow.filter((index) => played.has(index)))
  const own = allMoves.filter((move) => move.color === game.color)
  const moves = own.map((review): MoveRecord => {
    const kept = { ...previous.get(review.ply) }
    if (refined.has(review.ply)) {
      delete kept.secondUci
      delete kept.secondGapWp
    }
    if (review.category) {
      delete kept.goodMoveUcis
      delete kept.calmMoveGapCp
    }
    return { ...kept, ...recordOf(review), ...seconds.get(review.ply) }
  })

  return {
    ...game,
    analysisProfile: { ...REFINED_PROFILE },
    moves,
    allMoves,
    errors: errorsOf(own),
    allCp: positions.map((position) => position.cp),
  }
}

function recordOf(move: MoveReview): MoveRecord {
  return {
    ply: move.ply,
    san: move.san,
    beforeCp: move.beforeCp,
    afterCp: move.afterCp,
    fen: move.fen,
    bestUci: move.bestUci,
    bestPv: move.bestPv,
    bestMate: move.bestMate,
    afterMate: move.afterMate,
    beforeDepth: move.beforeDepth,
    afterDepth: move.afterDepth,
    playedUci: move.playedUci,
  }
}

function errorsOf(reviews: MoveReview[]): MoveError[] {
  return reviews.flatMap((move) =>
    move.category
      ? [{
          ply: move.ply,
          san: move.san,
          lossCp: move.lossCp,
          category: move.category,
          fen: move.fen,
          bestUci: move.bestUci,
          bestSan: move.bestSan,
          playedUci: move.playedUci,
        }]
      : [],
  )
}

/** Deuxième ligne du moteur : un seul coup marchait-il, ou plusieurs se valaient-ils ? */
function secondLineOf(score: { lines?: { cp: number; mate: number | null; best: string }[] }) {
  const [first, second] = score.lines ?? []
  if (!first || !second) return undefined
  // Scores des lignes : point de vue du camp au trait, c'est-à-dire le mien.
  const wp = (line: { cp: number; mate: number | null }) =>
    winPercent(line.mate === null ? line.cp : line.mate > 0 ? 10000 : -10000)
  return { secondUci: second.best, secondGapWp: Math.max(0, wp(first) - wp(second)) }
}

/** Analyse déjà faite avec les réglages actuels : inutile de la recalculer. */
export function reusableAnalysis(stored: AnalyzedGame[], url: string): AnalyzedGame | undefined {
  if (!url) return undefined
  return stored.find((game) => game.id === url
    && (game.analysisProfile?.id === ANALYSIS_PROFILE.id || game.analysisProfile?.id === REFINED_PROFILE.id
      || game.analysisProfile?.id === PLAYER_ONLY_REFINE_ID))
}

export async function analyzeGame(
  engine: StockfishEngine,
  game: ChessComGame,
  myColor: 'white' | 'black',
  onPly: (ply: number, plyCount: number) => void,
): Promise<AnalyzedGame> {
  const parsed: ParsedGame = parsePgn(game.pgn)
  // The PGN headers and Chess.com API payload must describe the same players and colors.
  // Otherwise the imported moves could be attributed to the wrong person in the report.
  validatePlayerHeaders(parsed, game)
  // An unfinished PGN has no trustworthy game result; reject it before spending engine time.
  const result = resultOf(parsed, myColor)
  const n = parsed.fens.length

  // Chaque position n'est évaluée qu'une fois : l'après d'un coup est l'avant du suivant.
  const cps: number[] = []
  const bests: (string | undefined)[] = []
  const principalVariations: (string[] | undefined)[] = []
  const mates: (number | null)[] = []
  const baseDepths: (number | undefined)[] = []
  for (let k = 0; k < n; k++) {
    onPly(k, n - 1)
    const score = await engine.evalPosition(parsed.fens[k], ANALYSIS_DEPTH, ANALYSIS_SKILL_LEVEL, ANALYSIS_MULTIPV)
    cps.push(toWhiteCp(score, parsed.turns[k]))
    bests.push(score.best)
    principalVariations.push(score.pv)
    mates.push(score.mate)
    baseDepths.push(score.depth)
  }

  const buildPositions = (): MovePositionAnalysis[] =>
    parsed.fens.map((_, index) => ({
      cp: cps[index],
      turn: parsed.turns[index],
      best: bests[index],
      pv: principalVariations[index],
      mate: mates[index],
      depth: baseDepths[index],
    }))

  const positions = buildPositions()
  let allMoves = buildMoveReviews(parsed.sans, parsed.fens, positions, MAX_STORED_PV_PLIES)

  const deepTargets = allMoves
    .filter((move) => move.color === myColor && move.dropWinPct >= DEEP_MIN_DROP_WP && move.ply + 1 < n)
    .sort((a, b) => b.dropWinPct - a.dropWinPct)
    .slice(0, DEEP_MAX_PLIES)

  const seconds = new Map<number, { secondUci: string; secondGapWp: number }>()
  if (deepTargets.length > 0) {
    for (const target of deepTargets) {
      try {
        onPly(target.ply, n - 1)
        const before = await engine.evalPosition(parsed.fens[target.ply], DEEP_ANALYSIS_DEPTH, ANALYSIS_SKILL_LEVEL, DEEP_MULTIPV)
        const after = await engine.evalPosition(parsed.fens[target.ply + 1], DEEP_ANALYSIS_DEPTH, ANALYSIS_SKILL_LEVEL, ANALYSIS_MULTIPV)
        positions[target.ply] = {
          cp: toWhiteCp(before, parsed.turns[target.ply]),
          turn: parsed.turns[target.ply],
          best: before.best,
          pv: before.pv,
          mate: before.mate,
          depth: before.depth,
        }
        positions[target.ply + 1] = {
          cp: toWhiteCp(after, parsed.turns[target.ply + 1]),
          turn: parsed.turns[target.ply + 1],
          best: after.best,
          pv: after.pv,
          mate: after.mate,
          depth: after.depth,
        }
        const second = secondLineOf(before)
        if (second) seconds.set(target.ply, second)
      } catch {
        // Une ré-analyse bloquée ne doit pas faire échouer la partie : on garde la profondeur 12.
        break
      }
    }
    allMoves = buildMoveReviews(parsed.sans, parsed.fens, positions, MAX_STORED_PV_PLIES)
  }

  // MultiPV est limité à deux positions calmes par partie pour maîtriser le temps d'import.
  // On ne cible que des positions non tactiques, sans échec, avec plusieurs coups légaux.
  const calmMoves = new Map<number, { goodMoveUcis: string[]; calmMoveGapCp: number }>()
  const calmTargets = allMoves
    .filter((move) => move.color === myColor
      && move.ply >= 12
      && move.category === null
      && move.bestMate === null
      && Math.abs(move.beforeCp) <= 300
      && (move.beforeDepth ?? 0) >= ANALYSIS_DEPTH
      && isCalmPosition(move.fen))
    .slice(0, CALM_MAX_POSITIONS)
  for (const target of calmTargets) {
    try {
      onPly(target.ply, n - 1)
      const score = await engine.evalPosition(target.fen, CALM_ANALYSIS_DEPTH, ANALYSIS_SKILL_LEVEL, CALM_MULTIPV)
      const alternatives = findCalmMoveSet(target.fen, score.lines, score.depth, CALM_ANALYSIS_DEPTH, CALM_MAX_GAP_CP)
      if (alternatives) calmMoves.set(target.ply, {
        goodMoveUcis: alternatives.goodMoveUcis,
        calmMoveGapCp: alternatives.gapCp,
      })
    } catch {
      // Une analyse MultiPV facultative ne doit jamais faire échouer l'import.
    }
  }

  // Garder la courbe alignée sur les positions réellement utilisées dans les fiches,
  // y compris les positions ré-analysées à profondeur supérieure.
  const allCp = positions.map((position) => position.cp)
  const ownReviews = allMoves.filter((move) => move.color === myColor)
  const moves: MoveRecord[] = ownReviews.map((move) => ({
    ...recordOf(move),
    ...seconds.get(move.ply),
    ...calmMoves.get(move.ply),
    ...clockOf(parsed, move.ply),
  }))
  const errors = errorsOf(ownReviews)

  const myHeader = myColor === 'white' ? 'WhiteElo' : 'BlackElo'
  const oppHeader = myColor === 'white' ? 'BlackElo' : 'WhiteElo'

  return {
    id: game.url || `${game.end_time}-${opponentOf(game, myColor)}`,
    opponent: opponentOf(game, myColor),
    color: myColor,
    result,
    date: new Date(game.end_time * 1000).toISOString(),
    url: game.url,
    timeClass: game.time_class,
    engineKind: engine.kind,
    engineName: engine.engineName ?? undefined,
    analysisProfile: { ...ANALYSIS_PROFILE },
    myRating: toRating(parsed.headers[myHeader]),
    oppRating: toRating(parsed.headers[oppHeader]),
    moves,
    allMoves,
    errors,
    allSans: parsed.sans,
    allFens: parsed.fens,
    allCp,
  }
}

function clockOf(game: ParsedGame, ply: number) {
  const after = game.clocks[ply]
  // Pendule avant mon coup : celle laissée à mon coup précédent, ou le temps de départ.
  const before = ply < 2 ? game.baseSeconds : game.clocks[ply - 2]
  if (game.baseSeconds === undefined || after === undefined || before === undefined) return {}
  return { baseSeconds: game.baseSeconds, clockBefore: before, spentSeconds: Math.max(0, before - after + game.increment) }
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

function toRating(value: string | undefined): number | undefined {
  const x = Number(value)
  return Number.isFinite(x) && x > 0 ? x : undefined
}

function opponentOf(game: ChessComGame, myColor: 'white' | 'black'): string {
  return myColor === 'white' ? game.black.username : game.white.username
}

function validatePlayerHeaders(parsed: ParsedGame, game: ChessComGame): void {
  const normalize = (value: string | undefined) => value?.trim().toLocaleLowerCase('en-US') ?? ''
  const pgnWhite = normalize(parsed.headers['White'])
  const pgnBlack = normalize(parsed.headers['Black'])
  const apiWhite = normalize(game.white?.username)
  const apiBlack = normalize(game.black?.username)
  if (!pgnWhite || !pgnBlack || !apiWhite || !apiBlack
    || pgnWhite !== apiWhite || pgnBlack !== apiBlack) {
    throw new Error('PGN player headers do not match the Chess.com game record')
  }
}

function resultOf(parsed: ParsedGame, myColor: 'white' | 'black'): 'win' | 'loss' | 'draw' {
  const result = parsed.headers['Result']
  if (result === '1/2-1/2') return 'draw'
  if (result !== '1-0' && result !== '0-1') {
    throw new Error(`PGN result is missing or unfinished: ${result ?? 'no Result header'}`)
  }
  const whiteWon = result === '1-0'
  return whiteWon === (myColor === 'white') ? 'win' : 'loss'
}
