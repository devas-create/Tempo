// Explications de coups sans LLM : chaque phrase repose sur un fait vérifiable
// par les règles des échecs (mat, fourchette, clouage, pièce sans défense,
// échec forcé, roque, promotion, pion passé, développement…). C'est un pilier
// du produit : mesuré, jamais inventé. Même principe que la vision produit.
import { Chess, type Square } from 'chess.js'
import type { Lang } from '../i18n'
import { winPercent } from './winPercent'
import { detectPinsAfterMove } from './tacticalPins'

export interface ExplanationInput {
  fen: string // position avant le coup joué
  san: string // coup joué
  bestSan?: string
  bestUci?: string
  beforeCp: number // point de vue des Blancs
  afterCp: number // point de vue des Blancs
  color: 'white' | 'black'
  bestMate?: number | null // mat forcé dispo avant le coup, en coups (POV du joueur)
  ply?: number // demi-coups joués depuis le début de la partie
  withMeasure?: boolean // ajouter la phrase « chances de gain » (défaut : oui)
}

export type MotifId =
  | 'mate'
  | 'mateThreat'
  | 'fork'
  | 'pin'
  | 'doubleCheck'
  | 'hanging'
  | 'forcedMove'
  | 'promotion'
  | 'castle'
  | 'backrank'
  | 'development'
  | 'passedPawn'
  | 'savedPiece'
  | 'goodMove'

export interface ExplanationFact {
  text: string
  motif?: MotifId
}

export interface Explanation {
  text: string
  facts: ExplanationFact[]
  motif?: MotifId
  motifLabel?: string
}

type PieceLike = {
  san: string
  from: string
  to: string
  promotion?: string
  piece: string
  color: 'w' | 'b'
  captured?: string
}

interface VulnerablePiece {
  type: string
  square: Square
  attackerType?: string
  attackerSquare?: Square
  overworked?: boolean // attaquée plus de fois qu'elle n'est défendue
}

interface ForkTarget {
  type: string
  square: Square
}

interface PinnedPiece {
  type: string
  square: Square
  byType: string
  bySquare: Square
}

const PIECE_NAMES = {
  fr: { q: 'dame', r: 'tour', b: 'fou', n: 'cavalier', p: 'pion', k: 'roi' },
  en: { q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn', k: 'king' },
} as const

type PieceType = keyof typeof PIECE_NAMES.fr

const PIECE_ARTICLE = {
  fr: { q: 'la', r: 'la', b: 'le', n: 'le', p: 'le', k: 'le' },
  en: { q: 'the', r: 'the', b: 'the', n: 'the', p: 'the', k: 'the' },
} as const

const PIECE_VALUE: Record<string, number> = { q: 9, r: 5, b: 3, n: 3, p: 1, k: 0 }

export const MOTIF_LABELS: Record<MotifId, Record<Lang, string>> = {
  mate: { fr: 'Mat', en: 'Mate' },
  mateThreat: { fr: 'Mat adverse', en: 'Mate threat' },
  fork: { fr: 'Fourchette', en: 'Fork' },
  pin: { fr: 'Clouage', en: 'Pin' },
  doubleCheck: { fr: 'Double échec', en: 'Double check' },
  hanging: { fr: 'Pièce sans défense', en: 'Undefended piece' },
  forcedMove: { fr: 'Coup forcé', en: 'Forcing move' },
  promotion: { fr: 'Promotion', en: 'Promotion' },
  castle: { fr: 'Sécurité du roi', en: 'King safety' },
  backrank: { fr: 'Dernière rangée', en: 'Back rank' },
  development: { fr: 'Développement', en: 'Development' },
  passedPawn: { fr: 'Pion passé', en: 'Passed pawn' },
  savedPiece: { fr: 'Pièce sauvée', en: 'Saved piece' },
  goodMove: { fr: 'Bon coup', en: 'Good move' },
}

/** Concept pédagogique lié au motif (pour le lien « en savoir plus »). */
export const motifConcept = (motif: MotifId): string | undefined =>
  ({
    fork: 'fork',
    pin: 'pin',
    hanging: 'hanging',
    backrank: 'backrank',
    development: 'development',
    mate: 'king',
    mateThreat: 'king',
    castle: 'king',
    forcedMove: 'threat',
    savedPiece: 'hanging',
    promotion: undefined,
    passedPawn: undefined,
    doubleCheck: undefined,
    goodMove: undefined,
  })[motif]

const TIPS: Partial<Record<MotifId, Record<Lang, string>>> = {
  mate: {
    fr: 'Avant de jouer, regarde d’abord les coups forcés : échecs et prises sont ceux qui décident.',
    en: 'Before moving, look at forcing moves first: checks and captures decide the game.',
  },
  mateThreat: {
    fr: 'Avant chaque coup, demande-toi ce que l’adversaire menace vraiment, pas seulement ce qu’il attaque.',
    en: 'Before each move, ask what your opponent really threatens, not just what they attack.',
  },
  fork: {
    fr: 'Avant chaque coup adverse, cherche la case d’où une seule pièce attaquerait deux des tiennes.',
    en: 'After each enemy move, look for the square from which one piece would attack two of yours.',
  },
  pin: {
    fr: 'Une pièce clouée ne peut plus défendre ailleurs : compte-la comme absente de ta défense.',
    en: 'A pinned piece can no longer defend elsewhere: count it as absent from your defence.',
  },
  hanging: {
    fr: 'Avant de bouger, vérifie ce que ton coup attaque… et surtout ce qu’il expose.',
    en: 'Before moving, check what your move attacks… and above all what it exposes.',
  },
  backrank: {
    fr: 'Un coup de pion devant le roi donne de l’air : c’est souvent la sécurité du royaume.',
    en: 'A pawn move in front of your king gives air: it often buys safety for the whole kingdom.',
  },
  castle: {
    fr: 'Roque tôt : un roi resté au centre est une cible toute désignée.',
    en: 'Castle early: a king left in the centre is a standing target.',
  },
  promotion: {
    fr: 'Un pion passé doit courir : c’est une pièce de plus pour la fin de partie.',
    en: 'A passed pawn should run: it is an extra piece for the endgame.',
  },
  forcedMove: {
    fr: 'Échec, prise, menace : dans cet ordre, cherche toujours les coups forcés d’abord.',
    en: 'Check, capture, threat: in that order, always look for forcing moves first.',
  },
  development: {
    fr: 'Dans l’ouverture, chaque coup doit activer une pièce : sort cavaliers et fous avant les pions du côté roi.',
    en: 'In the opening, every move should activate a piece: bring out knights and bishops before king-side pawns.',
  },
}

const otherColor = (color: 'w' | 'b') => (color === 'w' ? 'b' : 'w')

const parseMove = (fen: string, notation: string, uci = false): PieceLike | undefined => {
  try {
    const game = new Chess(fen)
    const move = uci
      ? game.move({ from: notation.slice(0, 2), to: notation.slice(2, 4), promotion: notation[4] || undefined })
      : game.move(notation)
    return (move as PieceLike) ?? undefined
  } catch {
    return undefined
  }
}

/** Y a-t-il un mat en un coup pour le camp au trait ? Renvoie sa notation SAN. */
const findMateInOne = (fen: string): string | undefined => {
  try {
    const game = new Chess(fen)
    if (game.isGameOver()) return undefined
    for (const san of game.moves()) {
      if (san.includes('#')) return san
    }
    return undefined
  } catch {
    return undefined
  }
}

const playQuiet = (fen: string, move: { from: string; to: string; promotion?: string }): Chess | null => {
  try {
    const game = new Chess(fen)
    return game.move({ from: move.from, to: move.to, promotion: move.promotion }) ? game : null
  } catch {
    return null
  }
}

/** L'attaquant le moins cher d'une liste de cases (type + case). */
const cheapestAttacker = (game: Chess, attackers: Square[]): { attackerType?: string; attackerSquare?: Square } => {
  if (attackers.length === 0) return {}
  const cheapestSquare = attackers.reduce((best, square) => {
    const value = PIECE_VALUE[game.get(square)?.type ?? 'p'] ?? 0
    const bestValue = PIECE_VALUE[game.get(best)?.type ?? 'p'] ?? 99
    return value < bestValue ? square : best
  }, attackers[0])
  return { attackerType: game.get(cheapestSquare)?.type, attackerSquare: cheapestSquare }
}

/** Pièces du camp qui vient de jouer, attaquées sans défense suffisante après le coup. */
const vulnerableAfter = (fen: string, played: PieceLike): VulnerablePiece[] => {
  try {
    const after = playQuiet(fen, played)
    if (!after) return []
    const mineColor = played.color
    const theirColor = otherColor(mineColor)
    const found: VulnerablePiece[] = []
    for (const row of after.board()) {
      for (const cell of row) {
        if (!cell || cell.color !== mineColor || cell.type === 'k') continue
        const attackers = after.attackers(cell.square, theirColor)
        if (attackers.length === 0) continue
        const defenders = after.attackers(cell.square, mineColor)
        if (defenders.length === 0) {
          found.push({ type: cell.type, square: cell.square, ...cheapestAttacker(after, attackers) })
          continue
        }
        const cheapest = attackers.reduce((min, square) => {
          const value = PIECE_VALUE[after.get(square)?.type ?? 'p'] ?? 0
          return value < min ? value : min
        }, 99)
        if (cheapest < PIECE_VALUE[cell.type]) {
          found.push({ type: cell.type, square: cell.square, ...cheapestAttacker(after, attackers) })
        } else if (attackers.length > defenders.length && PIECE_VALUE[cell.type] >= 3) {
          // Attaquée plus de fois qu'elle n'est défendue : l'échange de matériel est perdant.
          found.push({ type: cell.type, square: cell.square, ...cheapestAttacker(after, attackers), overworked: true })
        }
      }
    }
    return found
  } catch {
    return []
  }
}

/** La pièce déplacée par `move` attaque-t-elle au moins deux pièces adverses valables ? */
const findForkTargets = (
  fen: string,
  move: { from: string; to: string; promotion?: string; piece: string; color: 'w' | 'b' },
): ForkTarget[] | null => {
  try {
    const after = playQuiet(fen, move)
    if (!after) return null
    const mineColor = move.color
    const targets: ForkTarget[] = []
    for (const row of after.board()) {
      for (const cell of row) {
        if (!cell || cell.color === mineColor) continue
        if (after.attackers(cell.square, mineColor as 'w' | 'b').includes(move.to as Square)) {
          targets.push({ type: cell.type, square: cell.square })
        }
      }
    }
    if (targets.length < 2) return null
    const king = targets.find((target) => target.type === 'k')
    const others = targets
      .filter((target) => target.type !== 'k')
      .filter(
        (target) =>
          PIECE_VALUE[target.type] >= PIECE_VALUE[move.piece] ||
          after.attackers(target.square, otherColor(mineColor as 'w' | 'b')).length === 0,
      )
      .sort((a, b) => PIECE_VALUE[b.type] - PIECE_VALUE[a.type])
    const valid = king && others.length >= 1 ? [king, others[0]] : others.length >= 2 ? others.slice(0, 2) : null
    return valid
  } catch {
    return null
  }
}

const targetLabel = (lang: Lang, target: ForkTarget) =>
  lang === 'fr'
    ? `${PIECE_ARTICLE.fr[target.type as PieceType]} ${PIECE_NAMES.fr[target.type as PieceType]} (${target.square})`
    : `the ${PIECE_NAMES.en[target.type as PieceType]} (${target.square})`

/** Pièces de `color` clouées à leur roi par une pièce adverse (géométrie). */
const pinnedAgainstMe = (fen: string, color: 'w' | 'b'): PinnedPiece[] => {
  try {
    const game = new Chess(fen)
    const board = game.board()
    const found: PinnedPiece[] = []
    const coords: { row: number; file: number }[] = []
    for (let row = 0; row < 8; row++) {
      for (let file = 0; file < 8; file++) {
        const cell = board[row][file]
        if (cell && cell.color === color && cell.type === 'k') coords.push({ row, file })
      }
    }
    const king = coords[0]
    if (!king) return []
    const directions = [
      [-1, -1], [-1, 0], [-1, 1],
      [0, -1], [0, 1],
      [1, -1], [1, 0], [1, 1],
    ] as const
    for (const [dr, df] of directions) {
      let row = king.row + dr
      let file = king.file + df
      let first: { row: number; file: number; type: string } | null = null
      while (row >= 0 && row < 8 && file >= 0 && file < 8) {
        const cell = board[row][file]
        if (cell) {
          if (!first) {
            if (cell.color !== color || cell.type === 'k') break
            first = { row, file, type: cell.type }
          } else {
            const slider = board[row][file]
            if (slider && slider.color !== color) {
              const diagonal = dr !== 0 && df !== 0
              const usable = slider.type === 'q' || (diagonal ? slider.type === 'b' : slider.type === 'r')
              if (usable) {
                found.push({
                  type: first.type,
                  square: board[first.row][first.file]!.square,
                  byType: slider.type,
                  bySquare: slider.square,
                })
              }
            }
            break
          }
        }
        row += dr
        file += df
      }
    }
    return found
  } catch {
    return []
  }
}

/** Le segment a→b passe-t-il par `through` (aligné et strictement entre les deux) ? */
const betweenOnLine = (a: string, b: string, through: string): boolean => {
  const ax = a.charCodeAt(0)
  const ay = a.charCodeAt(1)
  const bx = b.charCodeAt(0)
  const by = b.charCodeAt(1)
  const tx = through.charCodeAt(0)
  const ty = through.charCodeAt(1)
  if ((bx - ax) * (ty - ay) - (by - ay) * (tx - ax) !== 0) return false
  const dot = (bx - ax) * (tx - ax) + (by - ay) * (ty - ay)
  const length = (bx - ax) ** 2 + (by - ay) ** 2
  return dot > 0 && dot < length
}

/** Le pion en `square` (couleur `color`) est-il passé ? */
const isPassedPawn = (fen: string, square: string, color: 'w' | 'b'): boolean => {
  try {
    const game = new Chess(fen)
    const board = game.board()
    const file = square.charCodeAt(0) - 97
    const rank = Number(square[1]) - 1
    for (let df = -1; df <= 1; df++) {
      const f = file + df
      if (f < 0 || f > 7) continue
      const ranks = color === 'w'
        ? Array.from({ length: 7 - rank }, (_, index) => rank + 1 + index)
        : Array.from({ length: rank }, (_, index) => rank - 1 - index)
      for (const r of ranks) {
        const cell = board[7 - r][f]
        if (cell && cell.color !== color && cell.type === 'p') return false
      }
    }
    return true
  } catch {
    return false
  }
}

/** Le roi de `color` est-il bloqué sur sa dernière rangée avec une grosse pièce adverse ? */
const backRankWeak = (fen: string, color: 'w' | 'b'): boolean => {
  try {
    const game = new Chess(fen)
    const board = game.board()
    const homeRank = color === 'w' ? 7 : 0
    let king: { row: number; file: number } | null = null
    for (let row = 0; row < 8; row++) {
      for (let file = 0; file < 8; file++) {
        const cell = board[row][file]
        if (cell && cell.color === color && cell.type === 'k') king = { row, file }
      }
    }
    if (!king || king.row !== homeRank) return false
    for (const df of [-1, 0, 1]) {
      const f = king.file + df
      if (f < 0 || f > 7) continue
      const inFront = board[homeRank + (color === 'w' ? -1 : 1)]?.[f]
      if (df !== 0) {
        const beside = board[homeRank][f]
        if (!beside || beside.color !== color) return false
      }
      if (inFront && inFront.color !== color) return false
    }
    return board.flat().some((cell) => cell && cell.color !== color && (cell.type === 'r' || cell.type === 'q'))
  } catch {
    return false
  }
}

/** L'adversaire a-t-il une fourchette imminente après le coup joué ? */
const opponentForkThreat = (fen: string): { san: string; targets: ForkTarget[] } | null => {
  try {
    const game = new Chess(fen)
    const candidates = game
      .moves({ verbose: true })
      .filter(
        (move) =>
          move.piece === 'n' ||
          move.san.includes('+') ||
          move.san.includes('x'),
      )
      .slice(0, 14)
    for (const move of candidates) {
      const targets = findForkTargets(fen, { from: move.from, to: move.to, promotion: move.promotion, piece: move.piece, color: move.color })
      if (targets) return { san: move.san, targets }
    }
    return null
  } catch {
    return null
  }
}

/** « ta tour » / « ton cavalier » / « your queen ». */
const myPiece = (lang: Lang, type: string) =>
  lang === 'fr'
    ? `${type === 'q' || type === 'r' ? 'ta' : 'ton'} ${PIECE_NAMES.fr[type as PieceType]}`
    : `your ${PIECE_NAMES.en[type as PieceType]}`

const aPiece = (lang: Lang, type: string) =>
  lang === 'fr' ? `${PIECE_ARTICLE.fr[type as PieceType]} ${PIECE_NAMES.fr[type as PieceType]}` : `the ${PIECE_NAMES.en[type as PieceType]}`


// ── Contexte de position : des messages utiles quel que soit le coup joué.

/** Écart de matériel en pions (positif = le camp `color` mène). */
const materialBalancePawns = (fen: string, color: 'w' | 'b'): number => {
  try {
    const game = new Chess(fen)
    let diff = 0
    for (const row of game.board()) {
      for (const cell of row) {
        if (!cell || cell.type === 'k') continue
        diff += cell.color === color ? PIECE_VALUE[cell.type] : -PIECE_VALUE[cell.type]
      }
    }
    return diff
  } catch {
    return 0
  }
}

/** Pièces mineures développées (hors cases d'origine) de chaque camp. */
const developmentCounts = (fen: string): { white: number; black: number } => {
  try {
    const game = new Chess(fen)
    const home: Record<'w' | 'b', Set<string>> = {
      w: new Set(['b1', 'g1', 'c1', 'f1']),
      b: new Set(['b8', 'g8', 'c8', 'f8']),
    }
    const counts = { white: 0, black: 0 }
    for (const row of game.board()) {
      for (const cell of row) {
        if (!cell || (cell.type !== 'n' && cell.type !== 'b')) continue
        if (!home[cell.color].has(cell.square)) counts[cell.color === 'w' ? 'white' : 'black'] += 1
      }
    }
    return counts
  } catch {
    return { white: 0, black: 0 }
  }
}

/** Le roi de `color` est-il encore sur sa case de départ (centre) ? */
const kingIsCentered = (fen: string, color: 'w' | 'b'): boolean => {
  try {
    const game = new Chess(fen)
    const home = color === 'w' ? 'e1' : 'e8'
    for (const row of game.board()) {
      for (const cell of row) {
        if (cell && cell.color === color && cell.type === 'k') return cell.square === home
      }
    }
    return false
  } catch {
    return false
  }
}

/** Les dames sont-elles hors du plateau (indicateur de finale) ? */
const isEndgame = (fen: string): boolean => {
  try {
    const game = new Chess(fen)
    return !game.board().flat().some((cell) => cell && cell.type === 'q')
  } catch {
    return false
  }
}

/** Pions passés de chaque camp (cases). */
const passedPawns = (fen: string): { white: string[]; black: string[] } => {
  try {
    const game = new Chess(fen)
    const result = { white: [] as string[], black: [] as string[] }
    for (const row of game.board()) {
      for (const cell of row) {
        if (!cell || cell.type !== 'p') continue
        if (isPassedPawn(fen, cell.square, cell.color)) result[cell.color === 'w' ? 'white' : 'black'].push(cell.square)
      }
    }
    return result
  } catch {
    return { white: [], black: [] }
  }
}

/** Le camp `color` a-t-il la paire de fous ? */
const hasBishopPair = (fen: string, color: 'w' | 'b'): boolean => {
  try {
    const game = new Chess(fen)
    return game.board().flat().filter((cell) => cell && cell.color === color && cell.type === 'b').length >= 2
  } catch {
    return false
  }
}

export function explainMoveDetailed(lang: Lang, input: ExplanationInput): Explanation {
  const my = (cp: number) => (input.color === 'white' ? cp : -cp)
  const before = winPercent(my(input.beforeCp))
  const after = winPercent(my(input.afterCp))
  const drop = Math.max(0, before - after)
  const played = parseMove(input.fen, input.san)
  const best = input.bestSan
    ? parseMove(input.fen, input.bestSan)
    : input.bestUci
      ? parseMove(input.fen, input.bestUci, true)
      : undefined
  const bestLabel = best?.san ?? input.bestSan ?? input.bestUci ?? ''
  const afterGame = played ? playQuiet(input.fen, played) : null
  const afterFen = afterGame?.fen() ?? input.fen
  const myColor: 'w' | 'b' = input.color === 'white' ? 'w' : 'b'
  const facts: ExplanationFact[] = []
  const seenMotifs = new Set<MotifId>()
  const setMotif = (id: MotifId) => {
    seenMotifs.add(id)
  }
  const addFact = (text: string, id?: MotifId) => {
    if (id) setMotif(id)
    facts.push({ text, motif: id })
  }

  // ── Coup suffisant : tous les points positifs repérables.
  if (drop < 10) {
    if (played?.san.includes('#')) {
      addFact(lang === 'fr' ? 'Mat ! Un coup forcé, parfaitement vu.' : 'Mate! A forcing move, perfectly spotted.', 'mate')
    }
    if (best && played && best.san === played.san) {
      addFact(lang === 'fr' ? 'Exactement le coup que préfère le moteur.' : 'Exactly the engine’s move.', 'goodMove')
    }
    if (played) {
      const playedFork = findForkTargets(input.fen, played)
      const playedUci = `${played.from}${played.to}${played.promotion ?? ''}`
      const playedPin = detectPinsAfterMove(input.fen, playedUci).find(
        (candidate) => candidate.pinner === played.to || betweenOnLine(candidate.pinner, candidate.pinned, played.from),
      )
      if (playedFork) {
        addFact(
          lang === 'fr'
            ? `Fourchette ! Ton coup attaque à la fois ${playedFork.map((target) => targetLabel(lang, target)).join(' et ')} : l’adversaire ne pourra en sauver qu’une.`
            : `Fork! Your move attacks both ${playedFork.map((target) => targetLabel(lang, target)).join(' and ')}: your opponent can only save one.`,
          'fork',
        )
      }
      if (!playedFork && playedPin) {
        const after = playQuiet(input.fen, played)
        const pinnedPiece = after?.get(playedPin.pinned as Square)
        addFact(
          lang === 'fr'
            ? `Bien vu : ce coup cloue ${pinnedPiece ? `${aPiece(lang, pinnedPiece.type)} en ${playedPin.pinned}` : 'une pièce adverse'} — elle ne peut plus bouger sans conséquence.`
            : `Well played: this move pins ${pinnedPiece ? `${aPiece(lang, pinnedPiece.type)} on ${playedPin.pinned}` : 'an enemy piece'} — it can no longer move without consequences.`,
          'pin',
        )
      }
      if (played.promotion) {
        addFact(lang === 'fr' ? 'La promotion se concrétise : bon calcul.' : 'The promotion is coming: well calculated.', 'promotion')
      }
      if (played.captured) {
        addFact(lang === 'fr' ? `Bonne prise : ${aPiece(lang, played.captured)} adverse tombe sans contrepartie.` : `Good capture: you win ${aPiece(lang, played.captured)} for free.`, 'goodMove')
      }
      if (played.san.includes('+') && !playedFork) {
        addFact(lang === 'fr' ? 'Bon coup forcé : l’échec met l’adversaire sous contrainte.' : 'Good forcing move: the check constrains your opponent.', 'forcedMove')
      }
      if (played.san.startsWith('O-O') || played.san.startsWith('O-O-O')) {
        addFact(lang === 'fr' ? 'Le roi à l’abri : c’est le bon réflexe.' : 'King sheltered: the right reflex.', 'castle')
      }
      if (!playedFork && !played.captured && !played.san.includes('+') && !played.promotion) {
        let saved = false
        try {
          const beforeGame = new Chess(input.fen)
          const wasAttacked = beforeGame.attackers(played.from as Square, otherColor(played.color)).length > 0
          if (wasAttacked && afterGame) {
            const stillAttacked = afterGame.attackers(played.to as Square, otherColor(played.color)).length > 0
            if (!stillAttacked) {
              saved = true
              addFact(
                lang === 'fr'
                  ? `Bien vu : ${myPiece(lang, played.piece)} était attaquée, tu l’as mise en sécurité.`
                  : `Well spotted: ${myPiece(lang, played.piece)} was attacked and you moved it to safety.`,
                'savedPiece',
              )
            }
          }
        } catch {
          // la règle saute si la position est inhabituelle
        }
        if (!saved && played.piece === 'p' && isPassedPawn(input.fen, played.to, played.color)) {
          addFact(
            lang === 'fr'
              ? 'Tu pousses ton pion passé : il n’a aucun pion adverse sur sa route, il doit courir vers la dame.'
              : 'You push your passed pawn: no enemy pawn stands in its way, it must run for the queen.',
            'passedPawn',
          )
        }
        if ((input.ply ?? 99) < 20 && (played.piece === 'n' || played.piece === 'b')) {
          const homeSquares = played.color === 'w' ? ['b1', 'g1', 'c1', 'f1'] : ['b8', 'g8', 'c8', 'f8']
          if (homeSquares.includes(played.from)) {
            addFact(
              lang === 'fr'
                ? `Tu développes ${myPiece(lang, played.piece)} : dans l’ouverture, chaque coup doit activer une pièce.`
                : `You develop ${myPiece(lang, played.piece)}: in the opening, every move should activate a piece.`,
              'development',
            )
          }
        }
      }
    }
    if (facts.length === 0) {
      addFact(lang === 'fr' ? 'Coup solide : ta position ne se dégrade pas.' : 'Solid move: your position does not get worse.', 'goodMove')
    }
  } else {
    // ── Erreur : on accumule tous les faits vérifiables, du plus grave au plus précis.

    // 1. Le coup joué permet à l'adversaire de mater en un coup.
    if (afterGame) {
      const opponentMate = findMateInOne(afterGame.fen())
      if (opponentMate) {
        addFact(
          lang === 'fr'
            ? `Danger : après ton coup, l’adversaire avait un mat en un coup (${opponentMate}).`
            : `Danger: after your move, your opponent had a mate in one (${opponentMate}).`,
          'mateThreat',
        )
      }
    }

    // 2. Mat immédiat raté.
    if (best?.san.includes('#')) {
      addFact(
        lang === 'fr'
          ? `Tu avais mat en un coup (${bestLabel}) : cherchais-tu les coups forcés d’abord ?`
          : `You had mate in one (${bestLabel}): did you check forcing moves first?`,
        'mate',
      )
    }

    // 3. Mat forcé en plusieurs coups raté.
    if (input.bestMate && input.bestMate >= 2 && best && !best.san.includes('#')) {
      addFact(
        lang === 'fr'
          ? `Le moteur trouvait un mat forcé en ${input.bestMate} coups (${bestLabel}).`
          : `The engine found a forced mate in ${input.bestMate} (${bestLabel}).`,
        'mate',
      )
    }

    // 4. Fourchette ratée.
    if (best) {
      const fork = findForkTargets(input.fen, best)
      if (fork) {
        addFact(
          lang === 'fr'
            ? `${bestLabel} était une fourchette : ta pièce attaquait à la fois ${fork.map((target) => targetLabel(lang, target)).join(' et ')}.`
            : `${bestLabel} was a fork: your piece attacked both ${fork.map((target) => targetLabel(lang, target)).join(' and ')}.`,
          'fork',
        )
      }
    }

    // 5. Prise gagnante ignorée / 6. mauvaise cible de prise.
    if (best?.captured && !played?.captured) {
      addFact(
        lang === 'fr'
          ? `Il y avait une prise gagnante : ${bestLabel} prenait ${aPiece(lang, best.captured)}.`
          : `There was a winning capture: ${bestLabel} took ${aPiece(lang, best.captured)}.`,
        'hanging',
      )
    } else if (best?.captured && played?.captured && PIECE_VALUE[best.captured] > PIECE_VALUE[played.captured]) {
      addFact(
        lang === 'fr'
          ? `Ta prise prenait ${aPiece(lang, played.captured)}, mais ${bestLabel} prenait ${aPiece(lang, best.captured)}.`
          : `Your capture took ${aPiece(lang, played.captured)}, but ${bestLabel} took ${aPiece(lang, best.captured)}.`,
        'hanging',
      )
    }

    // 7. Promotion ratée.
    if (best?.promotion && !played?.promotion) {
      addFact(
        lang === 'fr'
          ? `${bestLabel} promouvait ton pion : une pièce de plus, c’est souvent la victoire.`
          : `${bestLabel} promoted your pawn: one more piece often means the win.`,
        'promotion',
      )
    }

    // 8. Coup forcé (échec) disponible — sauf si la fourchette décrit déjà le meilleur coup.
    if (best?.san.includes('+') && !played?.san.includes('+') && !seenMotifs.has('fork')) {
      addFact(
        lang === 'fr'
          ? `${bestLabel} donnait échec : un coup forcé était à ta portée.`
          : `${bestLabel} gave check: a forcing move was available.`,
        'forcedMove',
      )
    }

    // 9. Roque raté.
    if (best?.san.startsWith('O-O') && !played?.san.startsWith('O-O')) {
      addFact(
        lang === 'fr'
          ? `${bestLabel} mettait ton roi à l’abri.`
          : `${bestLabel} would have sheltered your king.`,
        'castle',
      )
    }

    // 10. Pièces devenues vulnérables (ou échange perdant).
    if (played) {
      const vulnerable = vulnerableAfter(input.fen, played)
      if (vulnerable.length > 0) {
        const movedHanging = vulnerable.some((item) => item.square === (played.to as Square))
        if (played.captured && movedHanging) {
          const item = vulnerable.find((entry) => entry.square === (played.to as Square))!
          addFact(
            lang === 'fr'
              ? `Ton échange perd du matériel : après ${played.san}, ${myPiece(lang, item.type)} en ${item.square} sera reprise${item.attackerType ? ` par ${aPiece(lang, item.attackerType)}` : ''}.`
              : `Your trade loses material: after ${played.san}, ${myPiece(lang, item.type)} on ${item.square} will be recaptured${item.attackerType ? ` by ${aPiece(lang, item.attackerType)}` : ''}.`,
            'hanging',
          )
        } else {
          const describe = (item: VulnerablePiece) =>
            lang === 'fr'
              ? `${myPiece(lang, item.type)} en ${item.square}` +
                (item.attackerType ? ` (attaquée par ${aPiece(lang, item.attackerType)} en ${item.attackerSquare})` : '') +
                (item.overworked ? ' — attaquée plus de fois qu’elle n’est défendue' : '')
              : `${myPiece(lang, item.type)} on ${item.square}` +
                (item.attackerType ? ` (attacked by ${aPiece(lang, item.attackerType)} on ${item.attackerSquare})` : '') +
                (item.overworked ? ' — attacked more times than it is defended' : '')
          const queen = vulnerable.find((item) => item.type === 'q')
          if (queen) {
            addFact(
              lang === 'fr'
                ? `Ta dame est tombée : elle est ${queen.attackerType ? `attaquée par ${aPiece(lang, queen.attackerType)} en ${queen.attackerSquare}` : 'attaquée'} sans défense suffisante après ton coup.`
                : `Your queen is lost: it is ${queen.attackerType ? `attacked by ${aPiece(lang, queen.attackerType)} on ${queen.attackerSquare}` : 'attacked'} without enough defence after your move.`,
              'hanging',
            )
          } else {
            const list = vulnerable.slice(0, 2).map(describe).join(lang === 'fr' ? ' et ' : ' and ')
            addFact(
              lang === 'fr'
                ? `Après ton coup, ${list} ${vulnerable.slice(0, 2).length === 1 ? 'est' : 'sont'} en danger.`
                : `After your move, ${list} ${vulnerable.slice(0, 2).length === 1 ? 'is' : 'are'} in danger.`,
              'hanging',
            )
          }
        }
      }
    }

    // 11. Pièce clouée après le coup (elle ne peut plus bouger).
    if (afterGame) {
      const pins = pinnedAgainstMe(afterGame.fen(), myColor)
      const movedPinned = played ? pins.find((item) => item.square === (played.to as Square)) : undefined
      if (movedPinned) {
        addFact(
          lang === 'fr'
            ? `${myPiece(lang, movedPinned.type)[0].toUpperCase() + myPiece(lang, movedPinned.type).slice(1)} en ${movedPinned.square} est maintenant clouée par ${aPiece(lang, movedPinned.byType)} en ${movedPinned.bySquare} : elle ne peut plus bouger sans exposer ton roi.`
            : `${myPiece(lang, movedPinned.type)[0].toUpperCase() + myPiece(lang, movedPinned.type).slice(1)} on ${movedPinned.square} is now pinned by ${aPiece(lang, movedPinned.byType)} on ${movedPinned.bySquare}: it can no longer move without exposing your king.`,
          'pin',
        )
      }
    }

    // 12. Fourchette imminente de l'adversaire.
    if (afterGame) {
      const threat = opponentForkThreat(afterGame.fen())
      if (threat) {
        addFact(
          lang === 'fr'
            ? `Attention : l’adversaire prépare une fourchette — ${threat.san} attaquerait ${threat.targets.map((target) => targetLabel(lang, target)).join(' et ')}.`
            : `Careful: your opponent is preparing a fork — ${threat.san} would attack ${threat.targets.map((target) => targetLabel(lang, target)).join(' and ')}.`,
          'fork',
        )
      }
    }

    // 13. Roi bloqué sur sa dernière rangée.
    if (backRankWeak(afterFen, myColor)) {
      addFact(
        lang === 'fr'
          ? 'Ton roi manque d’air : bloqué sur sa dernière rangée, un échec vertical serait fatal.'
          : 'Your king is short of air: stuck on its back rank, a vertical check would be fatal.',
        'backrank',
      )
    }

    // 14. Repli : ce que le meilleur coup faisait, d'après la notation seule.
    if (facts.length === 0 && input.bestSan) {
      addFact(
        lang === 'fr'
          ? `Le moteur préférait ${bestLabel} dans cette position.`
          : `The engine preferred ${bestLabel} in this position.`,
      )
    }
  }

  // ── Contexte de position : 1 à 2 messages qui dépendent de la situation.
  const context: string[] = []
  const diff = materialBalancePawns(afterFen, myColor)
  if (diff !== 0) {
    const n = Math.abs(diff)
    const pluriel = n > 1 ? 's' : ''
    context.push(
      lang === 'fr'
        ? diff > 0
          ? `Au bilan tu mènes au matériel (l’équivalent de ${n} pion${pluriel} d’avance) : échangez pièces pour pièces.`
          : `Tu es en retard au matériel (l’équivalent de ${n} pion${pluriel}) : cherche des complications plutôt qu’un jeu tranquille.`
        : diff > 0
          ? `You are ahead in material (the equivalent of ${n} pawn${pluriel}): trade pieces whenever you can.`
          : `You are behind in material (the equivalent of ${n} pawn${pluriel}): look for complications rather than a quiet game.`,
    )
  }
  if ((input.ply ?? 99) < 24) {
    if (kingIsCentered(afterFen, myColor)) {
      context.push(
        lang === 'fr'
          ? 'Ton roi est encore au centre : le roque est la priorité des priorités.'
          : 'Your king is still in the centre: castling is the top priority.',
      )
    }
    const dev = developmentCounts(afterFen)
    const devDiff = myColor === 'w' ? dev.white - dev.black : dev.black - dev.white
    if (devDiff >= 2) {
      context.push(
        lang === 'fr'
          ? `Tu as ${devDiff} pièces de développement d’avance : ouvre des lignes pendant que c’est ton tour de jouer.`
          : `You are ${devDiff} pieces ahead in development: open lines while it is your turn.`,
      )
    } else if (devDiff <= -2) {
      context.push(
        lang === 'fr'
          ? `Tu es en retard de ${Math.abs(devDiff)} pièces de développement : sors tes pièces avant d’attaquer.`
          : `You are ${Math.abs(devDiff)} pieces behind in development: bring your pieces out before attacking.`,
      )
    }
  } else if ((input.ply ?? 99) >= 16) {
    const pawns = passedPawns(afterFen)
    const theirPawns = myColor === 'w' ? pawns.black : pawns.white
    const myPawns = myColor === 'w' ? pawns.white : pawns.black
    const theirHomeRank = myColor === 'w' ? '2' : '7'
    const myHomeRank = myColor === 'w' ? '7' : '2'
    const theirAdvanced = theirPawns.find((square) => square[1] === theirHomeRank)
    const myAdvanced = myPawns.find((square) => square[1] === myHomeRank)
    if (theirAdvanced) {
      context.push(
        lang === 'fr'
          ? `Le pion adverse en ${theirAdvanced} est à un pas de la dame : bloque-le ou prends-le, c'est l'urgence numéro une.`
          : `The enemy pawn on ${theirAdvanced} is one step from queening: block or capture it, that is priority number one.`,
      )
    } else if (theirPawns.length > 0) {
      context.push(
        lang === 'fr'
          ? `L'adversaire a un pion passé (${theirPawns[0]}) : garde une pièce devant lui ou devant sa case de promotion.`
          : `Your opponent has a passed pawn (${theirPawns[0]}): keep a piece in front of it or of its promotion square.`,
      )
    }
    if (myAdvanced) {
      context.push(
        lang === 'fr'
          ? `Ton pion passé en ${myAdvanced} est à un pas de la dame : pousse-le dès que c'est sûr.`
          : `Your passed pawn on ${myAdvanced} is one step from queening: push it as soon as it is safe.`,
      )
    } else if (myPawns.length > 0) {
      context.push(
        lang === 'fr'
          ? `Tu as un pion passé (${myPawns[0]}) : c'est ton atout — pousse-le ou appuie-le avec une pièce.`
          : `You have a passed pawn (${myPawns[0]}): it is your asset — push it or support it with a piece.`,
      )
    }
    if (context.length < 2 && hasBishopPair(afterFen, myColor)) {
      context.push(
        lang === 'fr'
          ? 'Tu as la paire de fous : évite d’échanger un des deux sans compensation, elle vaut en position ouverte.'
          : 'You have the bishop pair: avoid trading one without compensation, it shines in open positions.',
      )
    }
  }
  if (context.length < 2 && (input.ply ?? 99) >= 24 && isEndgame(afterFen)) {
    context.push(
      lang === 'fr'
        ? 'La finale approche : active ton roi, il devient une pièce offensive à part entière.'
        : 'The endgame is near: activate your king, it becomes a full attacking piece.',
    )
  }

  // Conseil pédagogique : une phrase de méthode sur le motif principal.
  const primaryMotif = facts.find((fact) => fact.motif && fact.motif !== 'goodMove')?.motif ?? facts.find((fact) => fact.motif)?.motif

  const finalFacts: ExplanationFact[] = [
    ...facts.slice(0, 4),
    ...context.slice(0, 2).map((text) => ({ text })),
  ]
  // Le conseil de méthode ne peut jamais être coupé par le contexte.
  if (primaryMotif && TIPS[primaryMotif]) {
    finalFacts.push({ text: TIPS[primaryMotif]![lang] })
  }

  // Quantification : toujours en dernier, uniquement sur les erreurs.
  if (drop >= 10 && input.withMeasure !== false) {
    finalFacts.push({
      text:
        lang === 'fr'
          ? `Tu passais de ${Math.round(before)} à ${Math.round(after)} % de chances de gain.`
          : `You went from ${Math.round(before)} to ${Math.round(after)}% winning chances.`,
    })
  }

  return {
    text: finalFacts.map((fact) => fact.text).join(' '),
    facts: finalFacts,
    motif: primaryMotif,
    motifLabel: primaryMotif ? MOTIF_LABELS[primaryMotif][lang] : undefined,
  }
}

export function explainMove(lang: Lang, input: ExplanationInput): string {
  return explainMoveDetailed(lang, input).text
}

/** Helpers internes exposés pour les tests. */
export const _internals = {
  backRankWeak,
  isPassedPawn,
  pinnedAgainstMe,
  vulnerableAfter,
  findForkTargets,
  findMateInOne,
  materialBalancePawns,
  developmentCounts,
  kingIsCentered,
  isEndgame,
  passedPawns,
  hasBishopPair,
}
