import { Chess } from 'chess.js'
import type { AnalyzedGame, MoveRecord } from '../data/games'
import {
  detectDoubleCheckAfterMove,
  detectForkAfterMove,
  detectNewlyHangingPiecesAfterMove,
} from './tacticalThemes'
import { checkUsesPin, detectPinsAfterMove, exploitsPin, mateReliesOnPin } from './tacticalPins'
import {
  detectDiscoveredAttackAfterMove,
  detectMateAfterMove,
  detectPromotionAfterMove,
  detectSkewerAfterMove,
} from './tacticalPatterns'
import { detectSacrificeInLine, hasLineData, mateOpportunity } from './linePatterns'
import { detectTrappedPieceAfterMove } from './tacticalTrapped'
import { detectOverloadedAfterMove } from './tacticalOverload'
import { detectQuietMoveAfterMove } from './tacticalQuiet'
import { motifProven } from './motifProof'
import { detectAttractionAfterMove } from './tacticalAttraction'
import { detectDeflectionAfterMove } from './tacticalDeflection'
import { winPercent } from './winPercent'
import { MAX_STORED_PV_PLIES } from './analyze'

export type DiagnosticThemeId =
  | 'fork'
  | 'double-check'
  | 'hanging-piece'
  | 'pin'
  | 'mate'
  | 'promotion'
  | 'discovered-attack'
  | 'skewer'
  | 'sacrifice'
  | 'trapped-piece'
  | 'overload'
  | 'quiet-move'
  | 'attraction'
  | 'deflection'
export type DiagnosticEvidence = 'insufficient' | 'isolated' | 'recurring'

export const DIAGNOSTIC_THEME_IDS: DiagnosticThemeId[] = [
  'fork',
  'double-check',
  'hanging-piece',
  'pin',
  'mate',
  'promotion',
  'discovered-attack',
  'skewer',
  'sacrifice',
  'trapped-piece',
  'overload',
  'quiet-move',
  'attraction',
  'deflection',
]

/**
 * Une occasion n'est « manquée » que si la ignorer a vraiment coûté : au moins 10 points de chances
 * de gain (le seuil d'une imprécision). Sinon le coup joué était à peu près aussi bon, ce n'est pas une faiblesse.
 */
export const MISSED_MIN_DROP_WP = 10

// Garde-fous opérationnels conservateurs, pas un intervalle de confiance statistique.
// Ils évitent de qualifier une tendance sur quelques coups ou une seule partie.
export const MIN_THEME_OPPORTUNITIES = 8
export const MIN_THEME_GAMES = 5

/**
 * Motifs dont le nom reste douteux même quand la variante gagne du matériel : la forme reconnue
 * n'est souvent pas la raison du gain. Ils restent listés, mais ne désignent jamais une faiblesse.
 */
export const UNCERTAIN_THEMES: ReadonlySet<DiagnosticThemeId> = new Set(['pin', 'overload', 'attraction', 'quiet-move', 'deflection'])

export interface SkillDiagnostic {
  themeId: DiagnosticThemeId
  found: number
  missed: number
  opportunities: number
  gamesObserved: number
  gamesWithMisses: number
  gamesWithOpportunities: number
  missedRate: number | null
  evidence: DiagnosticEvidence
}

interface Counts {
  found: number
  missed: number
  games: Set<string>
  missedGames: Set<string>
  opportunityGames: Set<string>
}

/**
 * Résume les motifs tactiques observables dans les parties importées.
 * Pour chaque coup, on compare le meilleur coup de Stockfish et le coup joué :
 * « trouvé » = le coup joué crée le motif sans coûter MISSED_MIN_DROP_WP points (ou est le coup de Stockfish) ; « manqué » = seul le meilleur coup le crée,
 * sa PV Stockfish est présente et entièrement légale, ET l'ignorer a coûté au moins
 * MISSED_MIN_DROP_WP points de chances de gain. Une faiblesse n'est dite récurrente
 * qu'après au moins trois occasions manquées réparties sur trois parties distinctes.
 * « Trouvé » signifie que le coup joué crée géométriquement le motif et reste bon selon
 * Stockfish ; cela ne prouve pas que le motif lui-même gagne du matériel. Une PV légale valide la ligne enregistrée, pas
 * la certitude que le motif est gagnant. Les détecteurs ne couvrent pas toutes les tactiques.
 *
 * Les mats (en 1, 2, 3… coups) et les sacrifices se lisent dans la ligne de Stockfish :
 * ils ne sont comptés que pour les parties analysées avec ces données (`bestMate`).
 */
export function detectSkillDiagnostics(games: AnalyzedGame[]): SkillDiagnostic[] {
  const counts = new Map<DiagnosticThemeId, Counts>(
    DIAGNOSTIC_THEME_IDS.map((id) => [id, { found: 0, missed: 0, games: new Set(), missedGames: new Set(), opportunityGames: new Set() }]),
  )

  for (const game of games) {
    const perTheme = diagnoseGame(game)
    for (const id of DIAGNOSTIC_THEME_IDS) {
      const { found, missed } = perTheme[id]
      const item = counts.get(id)!
      // Le détecteur « pièce en prise » est uniquement géométrique :
      // il ne vérifie ni les échanges ni les coups intermédiaires. On le retire
      // des statistiques jusqu'à disposer d'une validation par variante Stockfish.
      if (id === 'hanging-piece') continue
      item.found += found
      item.missed += missed
      if (found + missed > 0) item.opportunityGames.add(game.id)
      if (hasThemeDiagnosticCoverage(game, id)) item.games.add(game.id)
      if (missed > 0) item.missedGames.add(game.id)
    }
  }

  return DIAGNOSTIC_THEME_IDS.map((themeId) => {
    const item = counts.get(themeId)!
    const opportunities = item.found + item.missed
    const missedRate = opportunities > 0 ? item.missed / opportunities : null
    // Une récurrence exige plusieurs parties distinctes et une part notable
    // des occasions détectées, pas seulement un nombre brut de coups.
    const enoughEvidence = opportunities >= MIN_THEME_OPPORTUNITIES && item.opportunityGames.size >= MIN_THEME_GAMES
    const evidence: DiagnosticEvidence = !enoughEvidence
      ? 'insufficient'
      : !UNCERTAIN_THEMES.has(themeId) && item.missed >= 3 && item.missedGames.size >= 3 && missedRate !== null && missedRate >= 0.25
        ? 'recurring'
        : 'isolated'
    return {
      themeId,
      found: item.found,
      missed: item.missed,
      opportunities,
      gamesObserved: item.games.size,
      gamesWithMisses: item.missedGames.size,
      gamesWithOpportunities: item.opportunityGames.size,
      missedRate,
      evidence,
    }
  })
}

type GameCounts = Record<DiagnosticThemeId, { found: number; missed: number; missedAt: number[] }>

/** Positions de tes parties où le motif a été manqué, les plus récentes d'abord. */
export function missedPositions(games: AnalyzedGame[], theme: DiagnosticThemeId) {
  return games
    .slice()
    .sort((a, b) => +new Date(b.date) - +new Date(a.date))
    .flatMap((game) => diagnoseGame(game)[theme].missedAt.map((ply) => ({ gameId: game.id, opponent: game.opponent, ply })))
}

export interface GameThemeCounts {
  gameId: string
  date: string
  found: Partial<Record<DiagnosticThemeId, number>>
  missed: Partial<Record<DiagnosticThemeId, number>>
}

/** Motifs par partie : sert au suivi « tu entraînes ce motif, en rates-tu moins depuis ? ». */
export function skillDiagnosticsPerGame(games: AnalyzedGame[]): GameThemeCounts[] {
  return games.map((game) => {
    const counts = diagnoseGame(game)
    const found: Partial<Record<DiagnosticThemeId, number>> = {}
    const missed: Partial<Record<DiagnosticThemeId, number>> = {}
    for (const id of DIAGNOSTIC_THEME_IDS) {
      if (counts[id].found > 0) found[id] = counts[id].found
      if (counts[id].missed > 0) missed[id] = counts[id].missed
    }
    return { gameId: game.id, date: game.date, found, missed }
  })
}

// Le calcul d'une partie ne change pas tant que la partie ne change pas : on le garde pour les autres écrans.
// (WeakMap : l'entrée disparaît avec la partie, rien à nettoyer.)
const gameCache = new WeakMap<AnalyzedGame, GameCounts>()

/**
 * Couverture propre à chaque détecteur : une partie ne compte que si au moins
 * une décision contient les entrées réellement consommées par ce détecteur.
 * Les sacrifices dépendent d'une PV Stockfish et du marqueur de données de ligne ;
 * les autres thèmes de ce module sont calculés depuis la position et les coups.
 */
function hasThemeDiagnosticCoverage(game: AnalyzedGame, theme: DiagnosticThemeId): boolean {
  return (game.moves ?? []).some((move) => {
    if (!move.fen || !move.bestUci) return false
    const playedUci = move.playedUci ?? sanToUci(move)
    if (!playedUci || !isLegalMove(move.fen, move.bestUci) || !isLegalMove(move.fen, playedUci)) return false
    if (theme === 'sacrifice') {
      return hasLineData(move) && (move.bestPv?.length ?? 0) >= 3 &&
        isValidPrincipalVariation(move.fen, move.bestUci, move.bestPv)
    }
    return true
  })
}

function isLegalMove(fen: string, uci: string): boolean {
  if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) return false
  try {
    const position = new Chess(fen)
    return Boolean(position.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci[4],
    }))
  } catch {
    return false
  }
}

function diagnoseGame(game: AnalyzedGame): GameCounts {
  const cached = gameCache.get(game)
  if (cached) return cached

  const result = Object.fromEntries(
    DIAGNOSTIC_THEME_IDS.map((id) => [id, { found: 0, missed: 0, missedAt: [] }]),
  ) as unknown as GameCounts
  const miss = (id: DiagnosticThemeId, ply: number) => {
    result[id].missed += 1
    result[id].missedAt.push(ply)
  }

  for (const move of game.moves ?? []) {
    if (!move.fen || !move.bestUci) continue
    const playedUci = move.playedUci ?? sanToUci(move)
    // Ne jamais produire de diagnostic à partir d'un coup joué ou recommandé
    // qui ne peut pas être rejoué légalement depuis la position enregistrée.
    if (!playedUci || !isLegalMove(move.fen, move.bestUci) || !isLegalMove(move.fen, playedUci)) continue

    const costly = dropWp(move, game.color) >= MISSED_MIN_DROP_WP
    const lineData = hasLineData(move)

    // « Trouvé » et « manqué » suivent la même règle : la variante du moteur doit montrer le motif aboutir.
    // Sans elle (coup différent du sien), on ne sait pas ce que le coup joué obtient.
    if (playedUci === move.bestUci) {
      for (const id of themesCreatedBy(move.fen, playedUci)) {
        // Le signal géométrique « pièce en prise » est volontairement non comptabilisé :
        // une pièce attaquée sans défense n'est pas nécessairement gagnable.
        if (id === 'hanging-piece') continue
        // Le mat se lit dans la ligne de Stockfish, traité plus bas.
        if (id === 'mate' && lineData) continue
        if (motifProven(move.fen, move.bestPv, 0, id)) result[id].found += 1
      }
    }

    // Occasions manquées : coûteuses et rares, donc on ne calcule ce que crée le meilleur coup
    // et on ne rejoue sa variante que dans ce cas. Sinon, la plupart des coups n'ont rien à vérifier.
    // Les anciennes analyses n'ont pas de PV : elles ne comptent aucun motif.
    if (costly && move.bestUci !== playedUci) {
      const played = themesCreatedBy(move.fen, playedUci)
      const best = themesCreatedBy(move.fen, move.bestUci)
      const candidates = DIAGNOSTIC_THEME_IDS.filter(
        (id) => id !== 'hanging-piece' && id !== 'sacrifice' && !(id === 'mate' && lineData) && best.has(id) && !hadOtherWay(move, id)
          && motifProven(move.fen!, move.bestPv, 0, id),
      )
      // Combinaisons : le motif peut arriver plus loin dans la ligne (ex. déviation puis fourchette).
      const later = [...laterThemes(move.fen, move.bestPv), ...laterPromotion(move.bestPv)].filter(
        ({ id, index }) => !best.has(id) && !played.has(id) && !hadOtherWay(move, id) && motifProven(move.fen!, move.bestPv, index, id),
      ).map(({ id }) => id)
      const missedThemes = [...new Set([...candidates, ...later])]
      if (missedThemes.length > 0 && isValidPrincipalVariation(move.fen, move.bestUci, move.bestPv)) {
        for (const id of missedThemes) miss(id, move.ply)
      }
    }

    if (lineData) {
      // Mat forcé en N coups : trouvé si le coup joué le garde, manqué s'il le lâche et que cela a coûté.
      const mate = mateOpportunity(move)
      if (mate) {
        if (mate.kept) result.mate.found += 1
        else if (costly) miss('mate', move.ply)
      }
      // Sacrifice : trouvé seulement si le coup joué EST le coup de Stockfish (on ne connaît pas la ligne du coup joué).
      if (detectSacrificeInLine(move.fen, move.bestPv, move.bestUci, (move.bestPv?.length ?? 0) >= MAX_STORED_PV_PLIES)) {
        if (playedUci === move.bestUci) result.sacrifice.found += 1
        else if (costly && !hadOtherWay(move, 'sacrifice')) miss('sacrifice', move.ply)
      }
    }
  }

  gameCache.set(game, result)
  return result
}

/** Motifs géométriques qu'on accepte de chercher au-delà du premier coup. */
const LINE_THEMES: DiagnosticThemeId[] = ['fork', 'double-check', 'pin', 'discovered-attack', 'skewer']
const LINE_MAX_OWN_MOVES = 3

interface LaterTheme { id: DiagnosticThemeId; index: number }

/**
 * Motifs créés par mes 2e et 3e coups de la ligne Stockfish. Prudence : on ne continue que tant que
 * mes coups précédents sont forçants (échec ou prise), sinon le motif peut n'avoir aucun lien avec l'occasion.
 */
function laterThemes(fen: string, pv?: string[]): LaterTheme[] {
  const found: LaterTheme[] = []
  if (!pv?.length) return found
  try {
    const position = new Chess(fen)
    let forcing = true
    for (let i = 0; i < pv.length && i / 2 < LINE_MAX_OWN_MOVES && forcing; i += 1) {
      const uci = pv[i]
      const mine = i % 2 === 0
      if (mine && i > 0) {
        const themes = themesCreatedBy(position.fen(), uci)
        for (const id of LINE_THEMES) if (themes.has(id)) found.push({ id, index: i })
      }
      const move = position.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
      if (mine) forcing = Boolean(move.captured) || position.isCheck()
    }
  } catch {
    return []
  }
  return found
}

/**
 * Une promotion arrive souvent après des coups calmes (le pion avance) : on la cherche dans mes 3 premiers
 * coups de la ligne, sans exiger d'échec ni de prise. La légalité de la ligne est vérifiée par l'appelant.
 */
function laterPromotion(pv?: string[]): LaterTheme[] {
  const index = (pv ?? []).slice(0, LINE_MAX_OWN_MOVES * 2).findIndex((uci, i) => i % 2 === 0 && uci.length === 5)
  return index >= 0 ? [{ id: 'promotion', index }] : []
}

/** Le 2e coup valait presque autant sans ce motif : le motif n'était pas nécessaire, donc pas « manqué ». */
function hadOtherWay(move: MoveRecord, id: DiagnosticThemeId): boolean {
  if (!move.fen || !move.secondUci || move.secondGapWp === undefined || move.secondGapWp >= MISSED_MIN_DROP_WP) return false
  return !themesCreatedBy(move.fen, move.secondUci).has(id)
}

/** Motifs que crée un coup (les détecteurs partagent la même position, calculée une seule fois). */
export function themesCreatedBy(fen: string, uci: string): Set<DiagnosticThemeId> {
  const themes = new Set<DiagnosticThemeId>()
  if (detectForkAfterMove(fen, uci)) themes.add('fork')
  if (detectDoubleCheckAfterMove(fen, uci)) themes.add('double-check')
  if (createsPin(fen, uci) || exploitsPin(fen, uci) || mateReliesOnPin(fen, uci) || checkUsesPin(fen, uci)) themes.add('pin')
  if (detectMateAfterMove(fen, uci)) themes.add('mate')
  if (detectPromotionAfterMove(fen, uci)) themes.add('promotion')
  if (detectDiscoveredAttackAfterMove(fen, uci)) themes.add('discovered-attack')
  if (detectSkewerAfterMove(fen, uci)) themes.add('skewer')
  if (detectNewlyHangingPiecesAfterMove(fen, uci)) themes.add('hanging-piece')
  if (detectTrappedPieceAfterMove(fen, uci)) themes.add('trapped-piece')
  if (detectOverloadedAfterMove(fen, uci)) themes.add('overload')
  if (detectQuietMoveAfterMove(fen, uci)) themes.add('quiet-move')
  if (detectAttractionAfterMove(fen, uci)) themes.add('attraction')
  if (detectDeflectionAfterMove(fen, uci)) themes.add('deflection')
  return themes
}

/** Points de chances de gain perdus par le coup joué, du point de vue du joueur. */
function dropWp(move: MoveRecord, color: 'white' | 'black'): number {
  const mine = (cp: number) => (color === 'white' ? cp : -cp)
  return Math.max(0, winPercent(mine(move.beforeCp)) - winPercent(mine(move.afterCp)))
}

/** Le coup crée un clouage avec la pièce jouée (et non un clouage déjà présent avant le coup). */
function createsPin(fen: string, uci: string): boolean {
  const to = uci.slice(2, 4)
  return detectPinsAfterMove(fen, uci).some((pin) => pin.pinner === to)
}

function sanToUci(move: MoveRecord): string | undefined {
  if (!move.fen) return undefined
  try {
    const result = new Chess(move.fen).move(move.san)
    return result ? result.from + result.to + (result.promotion ?? '') : undefined
  } catch {
    return undefined
  }
}

/**
 * Vérifie que la PV enregistrée commence par le meilleur coup annoncé et que chaque
 * demi-coup peut être rejoué légalement depuis la position. Cela écarte les lignes
 * absentes, tronquées de façon incohérente ou associées à un autre coup.
 */
function isValidPrincipalVariation(fen: string, bestUci: string, pv?: string[]): boolean {
  if (!pv?.length || pv[0] !== bestUci) return false
  try {
    const position = new Chess(fen)
    for (const uci of pv) {
      if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) return false
      const move = position.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci[4],
      })
      if (!move) return false
    }
    return true
  } catch {
    return false
  }
}
