import { Chess } from 'chess.js'
import { parsePgn, type ParsedGame } from '../chess/parse'
import { toWhiteCp, type StockfishEngine } from '../engine/stockfish'
import type { ChessComGame } from '../chess/chesscom'
import type { AnalysisProfile, AnalyzedGame, MoveError, MoveRecord } from '../data/games'
import { buildMoveReviews, type MovePositionAnalysis } from './moveReview'
import { winPercent } from './winPercent'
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

/** Analyse déjà faite avec les réglages actuels : inutile de la recalculer. */
export function reusableAnalysis(stored: AnalyzedGame[], url: string): AnalyzedGame | undefined {
  if (!url) return undefined
  return stored.find((game) => game.id === url && game.analysisProfile?.id === ANALYSIS_PROFILE.id)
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
        const [first, second] = before.lines ?? []
        if (first && second) {
          // Scores des lignes : point de vue du camp au trait, c'est-à-dire le mien.
          const wp = (line: { cp: number; mate: number | null }) =>
            winPercent(line.mate === null ? line.cp : line.mate > 0 ? 10000 : -10000)
          seconds.set(target.ply, { secondUci: second.best, secondGapWp: Math.max(0, wp(first) - wp(second)) })
        }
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
    ...seconds.get(move.ply),
    ...calmMoves.get(move.ply),
    ...clockOf(parsed, move.ply),
  }))
  const errors: MoveError[] = ownReviews.flatMap((move) =>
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
