// Explications de coups sans LLM : chaque phrase repose sur un fait vérifiable
// par les règles des échecs (mat, fourchette, clouage, pièce sans défense,
// échec forcé, roque, promotion, pion passé, développement…). C'est un pilier
// du produit : mesuré, jamais inventé. Même principe que la vision produit.
import { Chess, type Square } from 'chess.js'
import type { Lang } from '../i18n'
import { winPercent } from './winPercent'
import { detectPinsAfterMove } from './tacticalPins'
import { detectSkewerAfterMove, detectDiscoveredAttackAfterMove } from './tacticalPatterns'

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
  level?: number // Elo estimé du joueur : sert à ne jamais dire l'évident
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
  | 'skewer'
  | 'discoveredAttack'
  | 'overload'
  | 'openFile'
  | 'kingShield'
  | 'structure'
  | 'mobility'
  | 'seventhRank'
  | 'outpost'
  | 'exchange'
  | 'battery'
  | 'trappedPiece'
  | 'kingAttack'
  | 'strongSquare'
  | 'connectedRooks'
  | 'bishopPair'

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
  skewer: { fr: 'Enfilade', en: 'Skewer' },
  discoveredAttack: { fr: 'Attaque à la découverte', en: 'Discovered attack' },
  overload: { fr: 'Pièce surchargée', en: 'Overloaded piece' },
  openFile: { fr: 'Colonne ouverte', en: 'Open file' },
  kingShield: { fr: 'Abri du roi', en: 'King shelter' },
  structure: { fr: 'Structure de pions', en: 'Pawn structure' },
  mobility: { fr: 'Mobilité', en: 'Mobility' },
  seventhRank: { fr: '7e rangée', en: 'Seventh rank' },
  outpost: { fr: 'Avant-poste', en: 'Outpost' },
  exchange: { fr: 'Échange gagnant', en: 'Won exchange' },
  battery: { fr: 'Batterie de tours', en: 'Rook battery' },
  trappedPiece: { fr: 'Pièce prisonnière', en: 'Trapped piece' },
  kingAttack: { fr: 'Attaque sur le roi', en: 'King attack' },
  strongSquare: { fr: 'Case forte', en: 'Strong square' },
  connectedRooks: { fr: 'Tours connectées', en: 'Connected rooks' },
  bishopPair: { fr: 'Paire de fous', en: 'Bishop pair' },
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
    skewer: undefined,
    discoveredAttack: 'threat',
    overload: 'hanging',
    openFile: undefined,
    kingShield: 'king',
    structure: undefined,
    mobility: undefined,
    seventhRank: undefined,
    outpost: undefined,
    exchange: undefined,
    battery: undefined,
    trappedPiece: 'hanging',
    kingAttack: 'king',
    strongSquare: undefined,
    connectedRooks: undefined,
    bishopPair: undefined,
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

/** Pièce de `color` défendant au moins deux pièces attaquées : surchargée. */
const findOverloaded = (fen: string, color: 'w' | 'b'): { square: Square; type: string; targets: { type: string; square: Square }[] } | null => {
  try {
    const game = new Chess(fen)
    const theirColor = otherColor(color)
    for (const row of game.board()) {
      for (const cell of row) {
        if (!cell || cell.color !== color || cell.type === 'k' || cell.type === 'p') continue
        const targets: { type: string; square: Square }[] = []
        for (const other of game.board().flat()) {
          if (!other || other.color !== color || other.square === cell.square || other.type === 'k') continue
          const attacked = game.attackers(other.square, theirColor).length > 0
          const defendedByCell = game.attackers(other.square, color).includes(cell.square)
          if (attacked && defendedByCell) targets.push({ type: other.type, square: other.square })
        }
        if (targets.length >= 2) return { square: cell.square, type: cell.type, targets: targets.slice(0, 2) }
      }
    }
    return null
  } catch {
    return null
  }
}

/** Première trouée : case vide de notre camp qu'aucun pion ne pourra défendre et que l'adversaire contrôle. */
const findHole = (fen: string, color: 'w' | 'b'): Square | null => {
  try {
    const game = new Chess(fen)
    const board = game.board()
    const theirColor = otherColor(color)
    const rows = color === 'w' ? [4, 3] : [3, 4]
    for (const row of rows) {
      for (let file = 2; file <= 5; file++) {
        const cell = board[row][file]
        if (cell) continue
        const square = ('abcdefgh'[file] + String(8 - row)) as Square
        if (board.flat().some((pawn) => pawn && pawn.color === color && pawn.type === 'p' && Math.abs(pawn.square.charCodeAt(0) - 97 - file) <= 1)) continue
        if (game.attackers(square, theirColor).length === 0) continue
        return square
      }
    }
    return null
  } catch {
    return null
  }
}

/** Le coup d'une prise ouvre-t-il entièrement la colonne d'arrivée ? */
const openFileAfterCapture = (fen: string, played: PieceLike): string | null => {
  try {
    const game = new Chess(fen)
    const move = game.move({ from: played.from, to: played.to, promotion: played.promotion })
    if (!move || !move.captured) return null
    const file = played.to.charCodeAt(0) - 97
    const anyPawn = game.board().flat().some((cell) => cell && cell.type === 'p' && cell.square.charCodeAt(0) - 97 === file)
    return anyPawn ? null : played.to[0]
  } catch {
    return null
  }
}

/** Un pion avancé a-t-il fissuré l'abri du roi roqué ? */
const shieldCracked = (fen: string, played: PieceLike): boolean => {
  try {
    const game = new Chess(fen)
    const kingHome: Record<'w' | 'b', { king: string; shield: string[] }> = {
      w: { king: 'g1', shield: ['f2', 'g2', 'h2'] },
      b: { king: 'g8', shield: ['f7', 'g7', 'h7'] },
    }
    const home = kingHome[played.color]
    const king = game.board().flat().find((cell) => cell && cell.color === played.color && cell.type === 'k')
    if (!king || king.square !== home.king) return false
    return played.piece === 'p' && home.shield.includes(played.from)
  } catch {
    return false
  }
}

/** Écart de mobilité : renvoie (mes coups, leurs coups) si calculable. */
const mobilityGap = (fen: string): { mine: number; theirs: number } | null => {
  try {
    const game = new Chess(fen)
    const parts = fen.split(' ')
    const theirs = game.moves().length
    if (parts[1] !== 'w' && parts[1] !== 'b') return null
    const swapped = [parts[0], parts[1] === 'w' ? 'b' : 'w', ...parts.slice(2)].join(' ')
    const mine = new Chess(swapped).moves().length
    return { mine, theirs }
  } catch {
    return null
  }
}

/** Pions doublés ou isolés : renvoie le défaut et les cases. */
const pawnStructureFlaws = (fen: string, color: 'w' | 'b'): { kind: 'doubled' | 'isolated'; squares: string[] } | null => {
  try {
    const game = new Chess(fen)
    const byFile: Record<number, string[]> = {}
    for (const cell of game.board().flat()) {
      if (!cell || cell.color !== color || cell.type !== 'p') continue
      const file = cell.square.charCodeAt(0) - 97
      byFile[file] = [...(byFile[file] ?? []), cell.square]
    }
    const entries = Object.entries(byFile)
    for (const [, squares] of entries) {
      if (squares.length >= 2) return { kind: 'doubled', squares }
    }
    for (const [file, squares] of entries) {
      const f = Number(file)
      if (!(f - 1 in byFile) && !(f + 1 in byFile)) return { kind: 'isolated', squares }
    }
    return null
  } catch {
    return null
  }
}

/** Cavalier au bord (fichier a/h) : mal placé. */
const knightOnRim = (fen: string, color: 'w' | 'b'): string | null => {
  try {
    const game = new Chess(fen)
    const knight = game.board().flat().find((cell) => cell && cell.color === color && cell.type === 'n' && (cell.square[0] === 'a' || cell.square[0] === 'h'))
    return knight?.square ?? null
  } catch {
    return null
  }
}

/** Dame adverse sans défenseur : une cible à chercher. */
const enemyQueenUndefended = (fen: string, myColor: 'w' | 'b'): string | null => {
  try {
    const game = new Chess(fen)
    const theirColor = otherColor(myColor)
    const queen = game.board().flat().find((cell) => cell && cell.color === theirColor && cell.type === 'q')
    if (!queen) return null
    return game.attackers(queen.square, theirColor).length === 0 ? queen.square : null
  } catch {
    return null
  }
}

/** La tour s'installe sur la 7e rangée adverse (2e pour les noirs) face aux pions. */
const rookToSeventh = (played: PieceLike | undefined): boolean =>
  !!played && played.piece === 'r' && ((played.color === 'w' && played.to[1] === '7') || (played.color === 'b' && played.to[1] === '2'))

/** Cavalier en avant-poste : en terres ennemies, protégé par un pion, inattaquable par les pions adverses. */
const knightOnOutpost = (afterFen: string, square: Square, color: 'w' | 'b'): boolean => {
  try {
    const game = new Chess(afterFen)
    const cell = game.get(square)
    if (!cell || cell.type !== 'n' || cell.color !== color) return false
    const rank = Number(square[1])
    const file = square.charCodeAt(0) - 97
    if (color === 'w' ? rank < 4 : rank > 5) return false
    const defended = game.attackers(square, color).some((sq) => game.get(sq)?.type === 'p')
    if (!defended) return false
    for (const pawn of game.board().flat()) {
      if (!pawn || pawn.color === color || pawn.type !== 'p') continue
      const pawnFile = pawn.square.charCodeAt(0) - 97
      const pawnRank = Number(pawn.square[1])
      if (Math.abs(pawnFile - file) === 1 && (color === 'w' ? pawnRank > rank : pawnRank < rank)) return false
    }
    return true
  } catch {
    return false
  }
}

/** Prise qui gagne l'échange : une pièce mineure capture une tour. */
const winsExchange = (played: PieceLike | undefined): boolean =>
  !!played && played.captured === 'r' && (played.piece === 'n' || played.piece === 'b')

/** Tour encore sur sa case d'origine, enfermée derrière ses propres pions. */
const passiveRook = (fen: string, color: 'w' | 'b'): Square | null => {
  try {
    const game = new Chess(fen)
    const homes = color === 'w' ? ['a1', 'h1'] : ['a8', 'h8']
    const rook = game.board().flat().find((cell) => cell && cell.color === color && cell.type === 'r' && homes.includes(cell.square))
    if (!rook) return null
    const file = rook.square.charCodeAt(0) - 97
    const othersOnFile = game.board().flat().some((cell) => cell && cell.square !== rook.square && cell.square.charCodeAt(0) - 97 === file)
    return othersOnFile ? rook.square : null
  } catch {
    return null
  }
}

/** Fou encore à la maison, enfermé par ses pions sur ses deux diagonales. */
const bishopHomeBlocked = (fen: string, color: 'w' | 'b'): Square | null => {
  try {
    const game = new Chess(fen)
    const homes = color === 'w' ? ['c1', 'f1'] : ['c8', 'f8']
    const bishop = game.board().flat().find((cell) => cell && cell.color === color && cell.type === 'b' && homes.includes(cell.square))
    if (!bishop) return null
    const dir = color === 'w' ? 1 : -1
    const homeRank = color === 'w' ? 1 : 8
    const file = bishop.square.charCodeAt(0) - 97
    const blocked = ([file - 1, file + 1] as number[]).filter((f) => {
      if (f < 0 || f > 7) return false
      const cell = game.get(('abcdefgh'[f] + String(homeRank + dir)) as Square)
      return !!cell && cell.color === color && cell.type === 'p'
    }).length
    return blocked >= 2 ? bishop.square : null
  } catch {
    return null
  }
}

/** Batterie : deux tours de `color` doublées sur la même colonne, sans pièce entre elles. */
const rookBattery = (afterFen: string, played: PieceLike): boolean => {
  try {
    if (played.piece !== 'r') return false
    const game = new Chess(afterFen)
    const file = played.to.charCodeAt(0) - 97
    const rooks = game.board().flat().filter((cell): cell is NonNullable<typeof cell> => !!cell && cell.color === played.color && cell.type === 'r' && cell.square.charCodeAt(0) - 97 === file)
    if (rooks.length < 2) return false
    const ranks = rooks.map((cell) => Number(cell.square[1])).sort((a, b) => a - b)
    for (let r = ranks[0] + 1; r < ranks[ranks.length - 1]; r++) {
      if (game.get(('abcdefgh'[file] + String(r)) as Square)) return false
    }
    return true
  } catch {
    return false
  }
}

/** La tour se place directement derrière un pion passé ami (règle de Tarrasch). */
const rookBehindPassedPawn = (afterFen: string, played: PieceLike): boolean => {
  try {
    if (played.piece !== 'r') return false
    const game = new Chess(afterFen)
    const file = played.to[0]
    const rank = Number(played.to[1])
    const pawnRank = played.color === 'w' ? rank + 1 : rank - 1
    if (pawnRank < 1 || pawnRank > 8) return false
    const pawn = game.get((file + String(pawnRank)) as Square)
    if (!pawn || pawn.color !== played.color || pawn.type !== 'p') return false
    return isPassedPawn(afterFen, (file + String(pawnRank)) as Square, played.color)
  } catch {
    return false
  }
}

/** Prise à valeur égale alors qu'on mène déjà au matériel : l'échange favorable. */
const favorableTrade = (played: PieceLike, beforeDiff: number): boolean =>
  !!played && !!played.captured && beforeDiff > 0 && PIECE_VALUE[played.captured] === PIECE_VALUE[played.piece]

/** Pièce prisonnière : attaquée par moins cher, toutes ses cases de fuite restent attaquées. */
const findTrappedPiece = (afterFen: string, color: 'w' | 'b'): { square: Square; type: string } | null => {
  try {
    const game = new Chess(afterFen)
    const theirColor = otherColor(color)
    for (const cell of game.board().flat()) {
      if (!cell || cell.color !== color || cell.type === 'k' || cell.type === 'p') continue
      const attackers = game.attackers(cell.square, theirColor)
      const cheapest = Math.min(...attackers.map((sq) => PIECE_VALUE[game.get(sq)?.type ?? 'k']))
      if (attackers.length === 0 || cheapest >= PIECE_VALUE[cell.type]) continue
      const escapes = game.moves({ square: cell.square, verbose: true })
      if (escapes.length === 0) continue
      const allCovered = escapes.every((move) => game.attackers(move.to as Square, theirColor).length > 0)
      if (allCovered) return { square: cell.square, type: cell.type }
    }
    return null
  } catch {
    return null
  }
}

/** Nombre de pièces adverses distinctes qui visent les cases autour de notre roi. */
const kingAttackersCount = (afterFen: string, color: 'w' | 'b'): number => {
  try {
    const game = new Chess(afterFen)
    const theirColor = otherColor(color)
    const king = game.board().flat().find((cell) => cell && cell.color === color && cell.type === 'k')
    if (!king) return 0
    const file = king.square.charCodeAt(0) - 97
    const rank = Number(king.square[1])
    const attackers = new Set<string>()
    for (let df = -1; df <= 1; df++) {
      for (let dr = -1; dr <= 1; dr++) {
        const f = file + df
        const r = rank + dr
        if (f < 0 || f > 7 || r < 1 || r > 8 || (df === 0 && dr === 0)) continue
        for (const sq of game.attackers(('abcdefgh'[f] + String(r)) as Square, theirColor)) {
          const piece = game.get(sq)
          if (piece && piece.type !== 'k') attackers.add(sq)
        }
      }
    }
    return attackers.size
  } catch {
    return 0
  }
}

/** Tour adverse postée sur notre 2e rangée : elle attaque les pions restés à la maison. */
const enemyRookOnSecondRank = (afterFen: string, color: 'w' | 'b'): Square | null => {
  try {
    const game = new Chess(afterFen)
    const targetRank = color === 'w' ? '2' : '7'
    const rook = game.board().flat().find((cell) => cell && cell.color !== color && cell.type === 'r' && cell.square[1] === targetRank)
    return rook?.square ?? null
  } catch {
    return null
  }
}

/** Pièce mineure adverse installée dans notre camp, que nos pions ne pourront jamais chasser. */
const enemyMinorInHole = (afterFen: string, color: 'w' | 'b'): { square: Square; type: string } | null => {
  try {
    const game = new Chess(afterFen)
    const board = game.board()
    const rows = color === 'w' ? [4, 3, 2] : [3, 4, 5]
    for (const row of rows) {
      for (let file = 1; file <= 6; file++) {
        const cell = board[row][file]
        if (!cell || cell.color === color || (cell.type !== 'n' && cell.type !== 'b')) continue
        const occupiedNear = board.flat().some((pawn) => pawn && pawn.color === color && pawn.type === 'p' && Math.abs(pawn.square.charCodeAt(0) - 97 - file) <= 1)
        if (occupiedNear) continue
        return { square: cell.square, type: cell.type }
      }
    }
    return null
  } catch {
    return null
  }
}

/** Danger de pat : on mène gros mais l'adversaire n'a presque plus de coups légaux. */
const stalemateRiskMoves = (afterGame: Chess, diff: number): number | null => {
  try {
    if (diff < 5 || afterGame.isCheckmate()) return null
    const moves = afterGame.moves().length
    return moves >= 1 && moves <= 2 ? moves : null
  } catch {
    return null
  }
}

/** Majorité de pions sur une aile : renvoie l'aile ou null. */
const pawnMajorityWing = (afterFen: string, color: 'w' | 'b'): 'queenside' | 'kingside' | null => {
  try {
    const game = new Chess(afterFen)
    const count = (c: 'w' | 'b', wing: 'q' | 'k') =>
      game.board().flat().filter((cell) => cell && cell.color === c && cell.type === 'p' && (wing === 'q' ? cell.square.charCodeAt(0) - 97 <= 3 : cell.square.charCodeAt(0) - 97 >= 4)).length
    if (count(color, 'q') - count(otherColor(color), 'q') >= 2) return 'queenside'
    if (count(color, 'k') - count(otherColor(color), 'k') >= 2) return 'kingside'
    return null
  } catch {
    return null
  }
}

/** Nombre d'îlots de pions (groupes de pions sur des fichiers non adjacents). */
const pawnIslandCount = (afterFen: string, color: 'w' | 'b'): number => {
  try {
    const game = new Chess(afterFen)
    const files = [...new Set(game.board().flat().filter((cell): cell is NonNullable<typeof cell> => !!cell && cell.color === color && cell.type === 'p').map((cell) => cell.square.charCodeAt(0) - 97))].sort((a, b) => a - b)
    let islands = 0
    let prev = -2
    for (const file of files) {
      if (file !== prev + 1) islands += 1
      prev = file
    }
    return islands
  } catch {
    return 0
  }
}

/** Le roi est-il loin du centre en finale (distance de Tchebychev > 2) ? */
const kingFarFromCenter = (afterFen: string, color: 'w' | 'b'): Square | null => {
  try {
    const game = new Chess(afterFen)
    const king = game.board().flat().find((cell) => cell && cell.color === color && cell.type === 'k')
    if (!king) return null
    const file = king.square.charCodeAt(0) - 97
    const rank = Number(king.square[1])
    const dist = Math.min(...[3, 4].flatMap((cf) => [3, 4].map((cr) => Math.max(Math.abs(file - cf), Math.abs(rank - cr)))))
    return dist > 2 ? king.square : null
  } catch {
    return null
  }
}

/** La tour prend une colonne devenue ouverte (aucun pion dessus). */
const rookToOpenFile = (afterFen: string, played: PieceLike): boolean => {
  try {
    if (played.piece !== 'r') return false
    const game = new Chess(afterFen)
    const file = played.to.charCodeAt(0) - 97
    return !game.board().flat().some((cell) => cell && cell.type === 'p' && cell.square.charCodeAt(0) - 97 === file)
  } catch {
    return false
  }
}

/** Pièce mineure installée en terres ennemies, que les pions adverses ne pourront jamais chasser. */
const minorOnStrongSquare = (afterFen: string, played: PieceLike): boolean => {
  try {
    if (played.piece !== 'n' && played.piece !== 'b') return false
    const game = new Chess(afterFen)
    const rank = Number(played.to[1])
    const file = played.to.charCodeAt(0) - 97
    if (played.color === 'w' ? rank < 4 : rank > 5) return false
    for (const pawn of game.board().flat()) {
      if (!pawn || pawn.color === played.color || pawn.type !== 'p') continue
      if (Math.abs(pawn.square.charCodeAt(0) - 97 - file) === 1) return false
    }
    return true
  } catch {
    return false
  }
}

/** Deux tours sur la même rangée, séparées uniquement par des cases vides. */
const rooksConnected = (afterFen: string, color: 'w' | 'b'): boolean => {
  try {
    const game = new Chess(afterFen)
    const rooks = game.board().flat().filter((cell): cell is NonNullable<typeof cell> => !!cell && cell.color === color && cell.type === 'r')
    for (let i = 0; i < rooks.length; i++) {
      for (let j = i + 1; j < rooks.length; j++) {
        if (rooks[i].square[1] !== rooks[j].square[1]) continue
        const rank = rooks[i].square[1]
        const f1 = rooks[i].square.charCodeAt(0) - 97
        const f2 = rooks[j].square.charCodeAt(0) - 97
        const lo = Math.min(f1, f2)
        const hi = Math.max(f1, f2)
        let clear = true
        for (let f = lo + 1; f < hi; f++) {
          if (game.get(('abcdefgh'[f] + rank) as Square)) clear = false
        }
        if (clear) return true
      }
    }
    return false
  } catch {
    return false
  }
}

/** Compte les fous d'un camp. */
const bishopCount = (fen: string, color: 'w' | 'b'): number => {
  try {
    const game = new Chess(fen)
    return game.board().flat().filter((cell) => cell && cell.color === color && cell.type === 'b').length
  } catch {
    return 0
  }
}

/** Pion passé ami directement bloqué par une pièce adverse. */
const blockedPassedPawn = (afterFen: string, color: 'w' | 'b'): { pawn: Square; blocker: string; blockerSquare: Square } | null => {
  try {
    const game = new Chess(afterFen)
    for (const cell of game.board().flat()) {
      if (!cell || cell.color !== color || cell.type !== 'p') continue
      if (!isPassedPawn(afterFen, cell.square, color)) continue
      const file = cell.square[0]
      const rank = Number(cell.square[1])
      const aheadRank = color === 'w' ? rank + 1 : rank - 1
      if (aheadRank < 1 || aheadRank > 8) continue
      const blocker = game.get((file + String(aheadRank)) as Square)
      if (blocker && blocker.color !== color) return { pawn: cell.square, blocker: blocker.type, blockerSquare: (file + String(aheadRank)) as Square }
    }
    return null
  } catch {
    return null
  }
}

/** Fou gêné par ses propres pions (fou « mauvais ») : au moins 4 pions amis sur sa couleur. */
const badBishopSquare = (afterFen: string, color: 'w' | 'b'): Square | null => {
  try {
    const game = new Chess(afterFen)
    for (const cell of game.board().flat()) {
      if (!cell || cell.color !== color || cell.type !== 'b') continue
      const file = cell.square.charCodeAt(0) - 97
      const rank = Number(cell.square[1])
      const parity = (file + rank) % 2
      const sameColorPawns = game.board().flat().filter((pawn) => {
        if (!pawn || pawn.color !== color || pawn.type !== 'p') return false
        return (pawn.square.charCodeAt(0) - 97 + Number(pawn.square[1])) % 2 === parity
      }).length
      if (sameColorPawns >= 4) return cell.square
    }
    return null
  } catch {
    return null
  }
}

/** Case du roi d'un camp. */
const kingSquareOf = (game: Chess, color: 'w' | 'b'): Square | null => {
  for (const cell of game.board().flat()) {
    if (cell && cell.type === 'k' && cell.color === color) return cell.square
  }
  return null
}

/** Vrai si TOUTES les cases autour du roi sont occupées par ses propres pièces ou contrôlées par l'adversaire. */
const kingNoAir = (fen: string, color: 'w' | 'b'): boolean => {
  try {
    const game = new Chess(fen)
    const kingSq = kingSquareOf(game, color)
    if (!kingSq) return false
    const enemy = otherColor(color)
    const file = kingSq.charCodeAt(0) - 97
    const rank = Number(kingSq[1])
    for (let df = -1; df <= 1; df++) {
      for (let dr = -1; dr <= 1; dr++) {
        if (df === 0 && dr === 0) continue
        const nf = file + df
        const nr = rank + dr
        if (nf < 0 || nf > 7 || nr < 1 || nr > 8) continue
        const sq = (String.fromCharCode(97 + nf) + String(nr)) as Square
        const occupant = game.get(sq)
        if (occupant && occupant.color === color) continue
        if (game.attackers(sq, enemy).length > 0) continue
        return false
      }
    }
    return true
  } catch {
    return false
  }
}

/** Course de pions : les deux camps ont un pion passé dont la route est libre, l'écart est serré. */
const promotionRace = (
  afterFen: string,
  color: 'w' | 'b',
): { mine: { square: string; steps: number }; theirs: { square: string; steps: number } } | null => {
  try {
    const game = new Chess(afterFen)
    const best = { w: null as { square: string; steps: number } | null, b: null as { square: string; steps: number } | null }
    for (const cell of game.board().flat()) {
      if (!cell || cell.type !== 'p') continue
      const rank = Number(cell.square[1])
      const dist = cell.color === 'w' ? 8 - rank : rank - 1
      if (dist > 6) continue
      const dir = cell.color === 'w' ? 1 : -1
      let clear = true
      for (let step = 1; step <= dist; step++) {
        const blocker = game.get((cell.square[0] + String(rank + dir * step)) as Square)
        if (blocker && blocker.type === 'p') {
          clear = false
          break
        }
      }
      if (!clear) continue
      const entry = { square: cell.square, steps: dist }
      const current = best[cell.color]
      if (!current || entry.steps < current.steps) best[cell.color] = entry
    }
    const mine = best[color]
    const theirs = best[otherColor(color)]
    if (!mine || !theirs) return null
    if (Math.abs(mine.steps - theirs.steps) > 1) return null
    return { mine, theirs }
  } catch {
    return null
  }
}

/** Ma pièce attaque une pièce adverse plus précieuse et sans vraie défense. */
const cheapUndefendedAttack = (
  afterGame: Chess,
  color: 'w' | 'b',
): { attackerSquare: Square; targetSquare: Square; targetType: string } | null => {
  try {
    const enemy = otherColor(color)
    for (const cell of afterGame.board().flat()) {
      if (!cell || cell.color !== enemy || cell.type === 'p' || cell.type === 'k') continue
      const targetValue = PIECE_VALUE[cell.type] ?? 0
      const cheaper = afterGame
        .attackers(cell.square, color)
        .filter((sq) => (PIECE_VALUE[afterGame.get(sq)?.type ?? 'p'] ?? 0) < targetValue)
      if (cheaper.length === 0) continue
      const defenders = afterGame.attackers(cell.square, enemy)
      const onlyKing = defenders.length > 0 && defenders.every((sq) => afterGame.get(sq)?.type === 'k')
      if (defenders.length > 0 && !onlyKing) continue
      if (onlyKing && cheaper.every((sq) => afterGame.attackers(sq, color).length === 0)) continue
      const cheapest = cheaper.sort(
        (a, b) => (PIECE_VALUE[afterGame.get(a)?.type ?? 'p'] ?? 0) - (PIECE_VALUE[afterGame.get(b)?.type ?? 'p'] ?? 0),
      )[0]
      return { attackerSquare: cheapest, targetSquare: cell.square, targetType: cell.type }
    }
    return null
  } catch {
    return null
  }
}

/** Fichier avec uniquement des pions adverses où une de mes tours est déjà postée. */
const semiOpenRookFile = (afterFen: string, color: 'w' | 'b'): string | null => {
  try {
    const game = new Chess(afterFen)
    for (const cell of game.board().flat()) {
      if (!cell || cell.color !== color || cell.type !== 'r') continue
      const file = cell.square[0]
      const pawns = game.board().flat().filter((p) => p && p.type === 'p' && p.square[0] === file)
      if (pawns.length === 0) continue
      if (pawns.every((p) => p!.color !== color)) return file
    }
    return null
  } catch {
    return null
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
  const bestGame = best ? playQuiet(input.fen, best) : null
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
            ? `Fourchette ! Ton coup attaque à la fois ${playedFork.map((target) => targetLabel(lang, target)).join(' et ')} : ce qui crée deux menaces simultanées.`
            : `Fork! Your move attacks both ${playedFork.map((target) => targetLabel(lang, target)).join(' and ')}: creating two simultaneous threats.`,
          'fork',
        )
      }
      const playedSkewer = !playedFork && detectSkewerAfterMove(input.fen, playedUci)
      if (!playedFork && playedSkewer && afterGame) {
        const front = afterGame.get(playedSkewer.front as Square)
        const back = afterGame.get(playedSkewer.back as Square)
        addFact(
          lang === 'fr'
            ? `Bien vu : ton coup crée une enfilade — ta pièce attaque ${front ? aPiece(lang, front.type) : 'une pièce'} en ${playedSkewer.front}, avec ${back ? aPiece(lang, back.type) : 'une pièce'} en ${playedSkewer.back} derrière : si la première s'écarte, la seconde tombe.`
            : `Well played: your move creates a skewer — your piece attacks ${front ? `the ${PIECE_NAMES.en[front.type as PieceType]}` : 'a piece'} on ${playedSkewer.front}, with ${back ? `the ${PIECE_NAMES.en[back.type as PieceType]}` : 'a piece'} on ${playedSkewer.back} behind: if the first one moves, the second falls.`,
          'skewer',
        )
      }
      const playedDiscovered = !playedFork && !playedSkewer && detectDiscoveredAttackAfterMove(input.fen, playedUci)
      if (!playedFork && !playedSkewer && playedDiscovered && afterGame && playedDiscovered.targets.length > 0) {
        const target = afterGame.get(playedDiscovered.targets[0] as Square)
        addFact(
          lang === 'fr'
            ? `Attaque à la découverte ! Ta pièce se dégage et en révèle une autre qui frappe ${target ? aPiece(lang, target.type) : 'une pièce'} adverse en ${playedDiscovered.targets[0]}.`
            : `Discovered attack! Your piece steps aside, revealing another one that hits the enemy ${target ? PIECE_NAMES.en[target.type as PieceType] : 'piece'} on ${playedDiscovered.targets[0]}.`,
          'discoveredAttack',
        )
      }
      if (!playedFork && !playedSkewer && !playedDiscovered && playedPin) {
        const pinnedPiece = afterGame?.get(playedPin.pinned as Square)
        addFact(
          lang === 'fr'
            ? `Bien vu : ce coup cloue ${pinnedPiece ? `${aPiece(lang, pinnedPiece.type)} en ${playedPin.pinned}` : 'une pièce adverse'} — elle ne peut plus bouger sans conséquence.`
            : `Well played: this move pins ${pinnedPiece ? `${aPiece(lang, pinnedPiece.type)} on ${playedPin.pinned}` : 'an enemy piece'} — it can no longer move without consequences.`,
          'pin',
        )
      }
      if (afterGame && afterGame.inCheck() && !played.san.includes('#')) {
        const enemyKing = kingSquareOf(afterGame, otherColor(myColor))
        if (enemyKing && afterGame.attackers(enemyKing, myColor).length >= 2) {
          addFact(
            lang === 'fr'
              ? 'Double échec ! Le roi adverse est attaqué par deux pièces à la fois : il doit bouger, aucun parade n’existe. C’est le coup le plus fort du jeu.'
              : 'Double check! The enemy king is attacked by two pieces at once: it must move, no block or capture exists. The strongest move in chess.',
            'doubleCheck',
          )
        }
      }
      if (afterGame && !played.san.includes('#') && kingNoAir(afterGame.fen(), otherColor(myColor))) {
        addFact(
          lang === 'fr'
            ? 'Le roi adverse manque de cases de fuite : elles sont occupées ou contrôlées. Cela peut créer des motifs d’attaque, mais ne signifie pas à lui seul qu’un mat existe.'
            : 'The enemy king has few escape squares: they are occupied or controlled. This can create attacking chances, but does not by itself mean mate is available.',
          'kingAttack',
        )
      }
      if (afterGame && !played.san.includes('#')) {
        const cheap = cheapUndefendedAttack(afterGame, myColor)
        if (cheap) {
          addFact(
            lang === 'fr'
              ? `Bien vu : ${myPiece(lang, afterGame.get(cheap.attackerSquare)?.type ?? 'p')} en ${cheap.attackerSquare} attaque ${aPiece(lang, cheap.targetType)} en ${cheap.targetSquare}, sans défense — si l’adversaire ne réagit pas, tu la gagnes.`
              : `Well spotted: your ${PIECE_NAMES.en[afterGame.get(cheap.attackerSquare)?.type as PieceType]} on ${cheap.attackerSquare} attacks the undefended ${PIECE_NAMES.en[cheap.targetType as PieceType]} on ${cheap.targetSquare} — if they do not react, you win it.`,
            'hanging',
          )
        }
      }
      if (rookToSeventh(played) && afterGame) {
        const enemyPawns = afterGame.board().flat().filter((cell) => cell && cell.color !== played!.color && cell.type === 'p' && cell.square[1] === played!.to[1]).length
        if (enemyPawns >= 1) {
          addFact(
            lang === 'fr'
              ? `Ta tour s'installe sur la 7e rangée : elle grignote les pions adverses et enferme leur roi sur sa dernière rangée.`
              : `Your rook settles on the seventh rank: it picks off enemy pawns and traps their king on its back rank.`,
            'seventhRank',
          )
        }
      }
      if (played.piece === 'n' && knightOnOutpost(afterFen, played.to as Square, played.color)) {
        addFact(
          lang === 'fr'
            ? `Cavalier en avant-poste sur ${played.to} : protégé par un pion, aucun pion adverse ne pourra le chasser. C'est une base d'attaque.`
            : `Knight outpost on ${played.to}: protected by a pawn, no enemy pawn can ever chase it away. A perfect attacking base.`,
          'outpost',
        )
      }
      if (played.piece === 'r' && afterGame && rookBattery(afterFen, played)) {
        addFact(
          lang === 'fr'
            ? `Batterie de tours sur la colonne ${played.to[0]} : la deuxième appuie la première, c'est une pression très difficile à défendre.`
            : `Rook battery on the ${played.to[0]}-file: the second rook backs up the first, very hard to defend.`,
          'battery',
        )
      }
      if (played.piece === 'r' && rookBehindPassedPawn(afterFen, played)) {
        addFact(
          lang === 'fr'
            ? `Ta tour se place derrière ton pion passé : c'est la règle d'or (Tarrasch) — derrière, elle le pousse et le protège à la fois.`
            : `Your rook goes behind your passed pawn: the golden rule (Tarrasch) — from behind, it pushes and protects it at once.`,
          'passedPawn',
        )
      }
      if (played.piece === 'r' && rookToOpenFile(afterFen, played)) {
        addFact(
          lang === 'fr'
            ? `Ta tour prend la colonne ${played.to[0]}, devenue ouverte : les colonnes ouvertes sont le territoire des tours, c'est là qu'elles sont les plus fortes.`
            : `Your rook takes the open ${played.to[0]}-file: open files are rook territory, that is where they are strongest.`,
          'openFile',
        )
      }
      const isOutpostKnight = played.piece === 'n' && knightOnOutpost(afterFen, played.to as Square, played.color)
      if (!isOutpostKnight && minorOnStrongSquare(afterFen, played)) {
        addFact(
          lang === 'fr'
            ? `Ta pièce s'installe en ${played.to} : aucun pion adverse ne pourra jamais la chasser — une base durable pour attaquer.`
            : `Your piece settles on ${played.to}: no enemy pawn can ever chase it away — a durable base to attack from.`,
          'strongSquare',
        )
      }
      if ((input.ply ?? 99) < 20 && rooksConnected(afterFen, played.color)) {
        addFact(
          lang === 'fr'
            ? `Tes tours sont connectées : c'est le signal que ton développement est terminé, toutes tes pièces participent au jeu.`
            : `Your rooks are connected: a sign your development is complete, every piece takes part in the game.`,
          'connectedRooks',
        )
      }
      if (played.promotion) {
        addFact(lang === 'fr' ? 'La promotion se concrétise : bon calcul.' : 'The promotion is coming: well calculated.', 'promotion')
      }
      if (played.captured) {
        addFact(lang === 'fr' ? `Tu prends ${aPiece(lang, played.captured)} adverse. Vérifie tout de même les possibilités de reprise et les conséquences de l’échange.` : `You capture ${aPiece(lang, played.captured)}. Still check for recaptures and the consequences of the exchange.`, 'goodMove')
        const beforeDiff = materialBalancePawns(input.fen, myColor)
        if (favorableTrade(played, beforeDiff)) {
          addFact(
            lang === 'fr'
              ? `Tu es déjà en avance au matériel : échange pièces contre pièces, chaque échange te rapproche de la victoire.`
              : `You are already ahead in material: trade piece for piece, every trade brings the win closer.`,
            'exchange',
          )
        }
        if (winsExchange(played)) {
          addFact(
            lang === 'fr'
              ? `Tu viens de gagner l'échange (une tour contre une pièce mineure) : c'est un avantage réel, mais il faut le concrétiser — évite les échanges de pions qui mènent au nul.`
              : `You just won the exchange (a rook for a minor piece): a real advantage, but convert it — avoid pawn trades that lead to a draw.`,
            'exchange',
          )
        }
        if (played.captured === 'b' && bishopCount(afterFen, myColor) >= 2 && bishopCount(input.fen, otherColor(myColor)) >= 2 && bishopCount(afterFen, otherColor(myColor)) <= 1) {
          addFact(
            lang === 'fr'
              ? `Tu captures le second fou adverse : il ne lui en reste qu'un, et ta paire de fous vaut de l'or en position ouverte.`
              : `You capture the enemy's second bishop: they are left with one, and your bishop pair is worth gold in open positions.`,
            'bishopPair',
          )
        }
        if (played.captured === 'q') {
          addFact(
            lang === 'fr'
              ? `La dame adverse sort du plateau : c'est la pièce la plus forte. Le jeu se calme, chaque petit détail compte maintenant deux fois.`
              : `The enemy queen leaves the board: the strongest piece is gone. The game calms down, every detail now matters twice as much.`,
            'goodMove',
          )
        }
        const openedFile = openFileAfterCapture(input.fen, played)
        if (openedFile && (input.level === undefined || input.level < 1600)) {
          addFact(
            lang === 'fr'
              ? `En prenant, tu ouvres la colonne ${openedFile} : regarde qui peut l'utiliser avec ses tours.`
              : `By capturing you open the ${openedFile}-file: see who can use it with the rooks.`,
            'openFile',
          )
        }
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
        if (!saved && played.piece === 'q' && (input.ply ?? 99) < 10 && Number(played.to[1]) >= 4) {
          addFact(
            lang === 'fr'
              ? 'Ta dame sort très tôt : l’adversaire peut la poursuivre et gagner des temps. Développe d’abord cavaliers et fous, roque — la dame après.'
              : 'Your queen comes out too early: your opponent can chase it and win tempi. Develop knights and bishops first, castle — the queen after.',
            'development',
          )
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

    // 4b. Enfilade ratée.
    if (best) {
      const skewer = detectSkewerAfterMove(input.fen, `${best.from}${best.to}${best.promotion ?? ''}`)
      if (skewer && bestGame) {
        const front = bestGame.get(skewer.front as Square)
        const back = bestGame.get(skewer.back as Square)
        addFact(
          lang === 'fr'
            ? `${bestLabel} était une enfilade : ta pièce attaquait ${front ? aPiece(lang, front.type) : 'une pièce'} en ${skewer.front}, avec ${back ? aPiece(lang, back.type) : 'une pièce'} en ${skewer.back} derrière — si l'une s'écarte, l'autre tombe.`
            : `${bestLabel} was a skewer: your piece attacked ${front ? `the ${PIECE_NAMES.en[front.type as PieceType]}` : 'a piece'} on ${skewer.front}, with ${back ? `the ${PIECE_NAMES.en[back.type as PieceType]}` : 'a piece'} on ${skewer.back} behind — if one moves, the other falls.`,
          'skewer',
        )
      }
    }

    // 4c. Attaque à la découverte ratée.
    if (best) {
      const discovered = detectDiscoveredAttackAfterMove(input.fen, `${best.from}${best.to}${best.promotion ?? ''}`)
      if (discovered && bestGame && discovered.targets.length > 0) {
        const target = bestGame.get(discovered.targets[0] as Square)
        addFact(
          lang === 'fr'
            ? `${bestLabel} était une attaque à la découverte : ta pièce se dégageait et en révélait une autre qui frappait ${target ? aPiece(lang, target.type) : 'une pièce'} adverse en ${discovered.targets[0]}.`
            : `${bestLabel} was a discovered attack: your piece stepped aside, revealing another one hitting the enemy ${target ? PIECE_NAMES.en[target.type as PieceType] : 'piece'} on ${discovered.targets[0]}.`,
          'discoveredAttack',
        )
      }
    }

    // 5. Prise gagnante ignorée / 6. mauvaise cible de prise.
    if (best?.captured && !played?.captured) {
      addFact(
        lang === 'fr'
          ? `Le moteur préférait ${bestLabel}, qui prenait ${aPiece(lang, best.captured)}.`
          : `The engine preferred ${bestLabel}, which captured ${aPiece(lang, best.captured)}.`,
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

    // 5b. Échange égal en retard matériel : chaque échange simple rapproche l'adversaire de la victoire.
    if (played?.captured && PIECE_VALUE[played.captured] === PIECE_VALUE[played.piece] && materialBalancePawns(input.fen, myColor) < 0) {
      addFact(
        lang === 'fr'
          ? 'Chaque échange simple arrange l’adversaire : tu es déjà en retard au matériel, il fallait garder les pièces et chercher des complications.'
          : 'Every even trade helps your opponent: you are already behind in material, keep the pieces and look for complications.',
        'exchange',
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

    // 7b. Sous-promotion alors que la dame était possible.
    if (played?.promotion && best?.promotion && played.promotion !== 'q' && best.promotion === 'q') {
      addFact(
        lang === 'fr'
          ? `Sous-promotion : ${bestLabel} donnait une dame, presque toujours le bon choix (sauf mat ou pat forcé).`
          : `Underpromotion: ${bestLabel} gave a queen, almost always the right choice (except forced mate or stalemate).`,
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

    // 10b. Pièce surchargée après le coup.
    if (afterGame) {
      const over = findOverloaded(afterGame.fen(), myColor)
      if (over) {
        const targets = over.targets.map((item) => `${aPiece(lang, item.type)} en ${item.square}`)
        addFact(
          lang === 'fr'
            ? `${myPiece(lang, over.type)[0].toUpperCase() + myPiece(lang, over.type).slice(1)} en ${over.square} défend à la fois ${targets.join(' et ')}, toutes deux attaquées : elle est surchargée, un des deux tombera.`
            : `${myPiece(lang, over.type)[0].toUpperCase() + myPiece(lang, over.type).slice(1)} on ${over.square} defends both ${targets.join(' and ')}, both attacked: it is overloaded, one of them will fall.`,
          'overload',
        )
      }
    }

    // 10c. Abri du roi fissuré par un coup de pion.
    if (played && shieldCracked(input.fen, played)) {
      addFact(
        lang === 'fr'
          ? 'Tu fissures l’abri de pions devant ton roi : ces pions étaient son bouclier, avance-les seulement si c’est nécessaire.'
          : 'You crack the pawn shelter in front of your king: those pawns were its shield, move them only when necessary.',
        'kingShield',
      )
    }

    // 10d. Pièce adverse prisonnière (aucune fuite sûre) : une cible à venir.
    if (afterGame) {
      const trapped = findTrappedPiece(afterGame.fen(), otherColor(myColor))
      if (trapped) {
        addFact(
          lang === 'fr'
            ? `${aPiece(lang, trapped.type)[0].toUpperCase() + aPiece(lang, trapped.type).slice(1)} adverse en ${trapped.square} est prisonnier : toutes ses cases de fuite restent contrôlées — attaque-le ou ignore-le, il ne peut plus bouger sans se perdre.`
            : `The enemy ${PIECE_NAMES.en[trapped.type as PieceType]} on ${trapped.square} is trapped: every escape square stays covered — attack it or ignore it, it can no longer move without being lost.`,
          'trappedPiece',
        )
      }
    }

    // 10e. Plusieurs pièces adverses visent les cases autour de notre roi.
    if (afterGame) {
      const attackers = kingAttackersCount(afterGame.fen(), myColor)
      if (attackers >= 3) {
        addFact(
          lang === 'fr'
            ? `${attackers} pièces adverses visent les cases autour de ton roi : l'attaque se prépare, renforce ta sécurité ou contre-attaque avant qu'il ne soit trop tard.`
            : `${attackers} enemy pieces aim at the squares around your king: the attack is building up, shore up your safety or counterattack before it is too late.`,
          'kingAttack',
        )
      }
    }

    // 10e-bis. Le roi n'a plus aucune case de fuite.
    if (afterGame && kingNoAir(afterGame.fen(), myColor)) {
      addFact(
        lang === 'fr'
          ? 'Ton roi n’a plus aucune case de fuite : toutes les cases autour de lui sont occupées ou contrôlées par l’adversaire. Un simple échec peut être fatal — donne-lui de l’air ou défends ces cases.'
          : 'Your king has no escape square left: every square around it is occupied or controlled by the enemy. A single check can be fatal — give it air or defend those squares.',
        'kingAttack',
      )
    }

    // 10f. Pièce mineure adverse installée dans une case que nos pions ne peuvent plus contester.
    if (afterGame) {
      const settler = enemyMinorInHole(afterGame.fen(), myColor)
      if (settler) {
        addFact(
          lang === 'fr'
            ? `${aPiece(lang, settler.type)[0].toUpperCase() + aPiece(lang, settler.type).slice(1)} adverse s'est installé en ${settler.square} : aucun de tes pions ne pourra le chasser — échange-le ou attaque-le avec une pièce.`
            : `The enemy ${PIECE_NAMES.en[settler.type as PieceType]} has settled on ${settler.square}: none of your pawns can ever chase it away — trade it off or attack it with a piece.`,
          'outpost',
        )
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

  // ── Contexte de position : 2 messages maximum, choisis selon la situation ET le niveau.
  const lvl = input.level
  const basics = lvl === undefined || lvl < 1400
  const basics2 = lvl === undefined || lvl < 1200
  const advanced = lvl === undefined || lvl >= 1200
  const midgame = (input.ply ?? 99) >= 16

  const contextCandidates: string[] = []
  const pushContext = (guard: boolean, text: string) => {
    if (guard && contextCandidates.length < 8) contextCandidates.push(text)
  }

  const diff = materialBalancePawns(afterFen, myColor)
  if (diff >= 2 && diff <= 3 && advanced) {
    pushContext(
      true,
      lang === 'fr'
        ? 'Tu as gagné l\'échange : la stratégie est simple — échange les pièces (pas les pions) et gagne avec ta tour contre sa pièce mineure.'
        : 'You are up the exchange: the plan is simple — trade pieces (not pawns) and win with your rook against their minor piece.',
    )
  } else if (diff <= -2 && diff >= -3 && advanced) {
    pushContext(
      true,
      lang === 'fr'
        ? 'Tu as cédé l\'échange : ta pièce mineure doit compenser par l\'activité — évite les échanges, complique la position et vise ses pions.'
        : 'You are down the exchange: your minor piece must compensate with activity — avoid trades, complicate the position and hit their pawns.',
    )
  } else if (diff !== 0) {
    const n = Math.abs(diff)
    const pluriel = n > 1 ? 's' : ''
    pushContext(
      basics,
      lang === 'fr'
        ? diff > 0
          ? `Au bilan tu mènes au matériel (l'équivalent de ${n} pion${pluriel} d'avance) : échangez pièces pour pièces.`
          : `Tu es en retard au matériel (l'équivalent de ${n} pion${pluriel}) : cherche des complications plutôt qu'un jeu tranquille.`
        : diff > 0
          ? `You are ahead in material (the equivalent of ${n} pawn${pluriel}): trade pieces whenever you can.`
          : `You are behind in material (the equivalent of ${n} pawn${pluriel}): look for complications rather than a quiet game.`,
    )
  }

  const stalemateMoves = stalemateRiskMoves(afterGame as Chess, Math.abs(diff))
  if (stalemateMoves !== null) {
    pushContext(
      true,
      lang === 'fr'
        ? `Tu gagnes largement, mais ton adversaire n'a plus que ${stalemateMoves} coup${stalemateMoves > 1 ? 's' : ''} ${stalemateMoves > 1 ? 'légaux' : 'légal'} : attention au pat — il ne doit jamais rester sans coup.`
        : `You are winning big, but your opponent has only ${stalemateMoves} legal move${stalemateMoves > 1 ? 's' : ''} left: beware of stalemate — never leave them moveless.`,
    )
  }
  if (midgame) {
    if (kingIsCentered(afterFen, myColor)) {
      pushContext(
        true,
        lang === 'fr'
          ? 'Ton roi dort encore au centre alors que les dames sont sur l\'échiquier : roque ou prépare-lui un abri, c\'est la cible numéro une de l\'adversaire.'
          : 'Your king is still in the centre with queens on the board: castle or build it a shelter, it is the opponent’s target number one.',
      )
    }
    const blockedPawn = blockedPassedPawn(afterFen, myColor)
    if (blockedPawn) {
      pushContext(
        true,
        lang === 'fr'
          ? `Ton pion passé en ${blockedPawn.pawn} est bloqué par ${aPiece(lang, blockedPawn.blocker)} adverse en ${blockedPawn.blockerSquare} : dégage le bloqueur (échange-le ou attaque-le), le pion ne progressera jamais seul.`
          : `Your passed pawn on ${blockedPawn.pawn} is blockaded by the enemy ${PIECE_NAMES.en[blockedPawn.blocker as PieceType]} on ${blockedPawn.blockerSquare}: remove the blocker (trade it or attack it), the pawn will never advance on its own.`,
      )
    }
    const inactiveRook = passiveRook(afterFen, myColor)
    if (inactiveRook && advanced) {
      pushContext(
        true,
        lang === 'fr'
          ? `Ta tour en ${inactiveRook} dort sur sa case de départ : donne-lui une colonne ouverte ou une rangée à investir.`
          : `Your rook on ${inactiveRook} is asleep on its starting square: give it an open file or a rank to invade.`,
      )
    }
    const semiFile = semiOpenRookFile(afterFen, myColor)
    if (semiFile && advanced) {
      pushContext(
        true,
        lang === 'fr'
          ? `Ta tour contrôle la colonne ${semiFile}, semi-ouverte : il n'y a que des pions adverses dessus — double-la avec l'autre tour ou envahis les rangées adverses.`
          : `Your rook controls the semi-open ${semiFile}-file: only enemy pawns are on it — double it with the other rook or invade their ranks.`,
      )
    }
    const blockedBishop = bishopHomeBlocked(afterFen, myColor)
    if (blockedBishop && advanced) {
      pushContext(
        true,
        lang === 'fr'
          ? `Ton fou en ${blockedBishop} est enfermé derrière ses pions : libère sa diagonale avant qu'il ne reste spectateur.`
          : `Your bishop on ${blockedBishop} is trapped behind its pawns: free its diagonal before it stays a spectator.`,
      )
    }
    const raider = enemyRookOnSecondRank(afterFen, myColor)
    if (raider) {
      pushContext(
        true,
        lang === 'fr'
          ? `La tour adverse est postée en ${raider}, sur ta 2e rangée : elle attaque tes pions restés à la maison — chasse-la ou protège-les.`
          : `The enemy rook sits on ${raider}, on your second rank: it attacks the pawns still at home — chase it away or defend them.`,
      )
    }
    const poorBishop = badBishopSquare(afterFen, myColor)
    if (poorBishop && advanced) {
      pushContext(
        true,
        lang === 'fr'
          ? `Ton fou en ${poorBishop} est gêné par tes propres pions (fou « mauvais ») : libère sa diagonale ou échange-le contre une pièce active.`
          : `Your bishop on ${poorBishop} is hemmed in by your own pawns (a "bad bishop"): free its diagonal or trade it for an active piece.`,
      )
    }
    const hole = findHole(afterFen, myColor)
    if (hole) {
      pushContext(
        lvl === undefined || lvl >= 900,
        lang === 'fr'
          ? `La case ${hole} est une trouée : aucun de tes pions ne peut la défendre, une pièce adverse peut s'y installer.`
          : `Square ${hole} is a hole: none of your pawns can ever defend it, an enemy piece can settle there.`,
      )
    }
    if (advanced) {
      const mobility = mobilityGap(afterFen)
      if (mobility && mobility.theirs >= 15 && mobility.mine * 5 <= mobility.theirs * 3) {
        pushContext(
          true,
          lang === 'fr'
            ? `Ta position est étouffée : tes pièces contrôlent bien moins de cases que les siennes (${mobility.mine} contre ${mobility.theirs}). Cherche à échanger une pièce pour respirer.`
            : `Your position is cramped: your pieces control far fewer squares than theirs (${mobility.mine} vs ${mobility.theirs}). Trade a piece to breathe.`,
        )
      }
      const queenTarget = enemyQueenUndefended(afterFen, myColor)
      if (queenTarget) {
        pushContext(
          lvl === undefined || lvl < 1600,
          lang === 'fr'
            ? `La dame adverse en ${queenTarget} n'est pas défendue : cherche le moyen de la frapper.`
            : `The enemy queen on ${queenTarget} is undefended: look for a way to hit it.`,
        )
      }
    }
    if (basics) {
      const pawns = passedPawns(afterFen)
      const theirPawns = myColor === 'w' ? pawns.black : pawns.white
      const myPawns = myColor === 'w' ? pawns.white : pawns.black
      const theirHomeRank = myColor === 'w' ? '2' : '7'
      const myHomeRank = myColor === 'w' ? '7' : '2'
      const theirAdvanced = theirPawns.find((square) => square[1] === theirHomeRank)
      const myAdvanced = myPawns.find((square) => square[1] === myHomeRank)
      if (theirAdvanced) {
        pushContext(
          true,
          lang === 'fr'
            ? `Le pion adverse en ${theirAdvanced} est à un pas de la dame : bloque-le ou prends-le, c'est l'urgence numéro une.`
            : `The enemy pawn on ${theirAdvanced} is one step from queening: block or capture it, that is priority number one.`,
        )
      } else if (theirPawns.length > 0) {
        pushContext(
          true,
          lang === 'fr'
            ? `L'adversaire a un pion passé (${theirPawns[0]}) : garde une pièce devant lui ou devant sa case de promotion.`
            : `Your opponent has a passed pawn (${theirPawns[0]}): keep a piece in front of it or of its promotion square.`,
        )
      }
      if (myAdvanced) {
        pushContext(
          true,
          lang === 'fr'
            ? `Ton pion passé en ${myAdvanced} est à un pas de la dame : pousse-le dès que c'est sûr.`
            : `Your passed pawn on ${myAdvanced} is one step from queening: push it as soon as it is safe.`,
        )
      } else if (myPawns.length > 0) {
        pushContext(
          true,
          lang === 'fr'
            ? `Tu as un pion passé (${myPawns[0]}) : c'est ton atout — pousse-le ou appuie-le avec une pièce.`
            : `You have a passed pawn (${myPawns[0]}): it is your asset — push it or support it with a piece.`,
        )
      }
      const race = promotionRace(afterFen, myColor)
      if (race) {
        pushContext(
          lvl === undefined || lvl >= 900,
          lang === 'fr'
            ? `Course de pions : ton pion en ${race.mine.square} dame en ${race.mine.steps} coup${race.mine.steps > 1 ? 's' : ''}, le sien en ${race.theirs.square} en ${race.theirs.steps} — compte les coups, chaque tempo compte.`
            : `Pawn race: your pawn on ${race.mine.square} queens in ${race.mine.steps} move${race.mine.steps > 1 ? 's' : ''}, theirs on ${race.theirs.square} in ${race.theirs.steps} — count the moves, every tempo counts.`,
        )
      }
    }
    if (basics) {
      const passedMine = myColor === 'w' ? passedPawns(afterFen).white : passedPawns(afterFen).black
      const files = passedMine.map((square) => square.charCodeAt(0) - 97)
      if (passedMine.length >= 2 && files.some((f) => files.includes(f + 1))) {
        pushContext(
          true,
          lang === 'fr'
            ? `Tes pions passés (${passedMine.join(', ')}) sont connectés : poussez-les ensemble, ils se défendent mutuellement.`
            : `Your passed pawns (${passedMine.join(', ')}) are connected: push them together, they defend each other.`,
        )
      }
    }
    if (basics2) {
      const flaw = pawnStructureFlaws(afterFen, myColor)
      if (flaw) {
        pushContext(
          true,
          lang === 'fr'
            ? flaw.kind === 'doubled'
              ? `Tes pions (${flaw.squares.join(' et ')}) sont doublés : ils ne peuvent plus se défendre entre eux.`
              : `Tes pions (${flaw.squares.join(' et ')}) sont isolés : aucun pion voisin ne peut les défendre.`
            : flaw.kind === 'doubled'
              ? `Your pawns (${flaw.squares.join(' and ')}) are doubled: they can no longer defend each other.`
              : `Your pawns (${flaw.squares.join(' and ')}) are isolated: no neighbour pawn can defend them.`,
        )
      }
      const islands = pawnIslandCount(afterFen, myColor)
      if (islands >= 3) {
        pushContext(
          true,
          lang === 'fr'
            ? `Tes pions forment ${islands} îlots séparés : chaque îlot est une faiblesse que l'adversaire peut attaquer, garde une structure plus simple.`
            : `Your pawns form ${islands} separate islands: each island is a weakness your opponent can attack, keep a simpler structure.`,
        )
      }
      const rim = knightOnRim(afterFen, myColor)
      if (rim) {
        pushContext(
          true,
          lang === 'fr'
            ? `Ton cavalier en ${rim} est au bord de l'échiquier : il ne contrôle presque rien, replace-le vers le centre.`
            : `Your knight on ${rim} is on the rim: it barely controls anything, bring it toward the centre.`,
        )
      }
    }
    if (advanced && pawnIslandCount(afterFen, otherColor(myColor)) >= 3) {
      pushContext(
        true,
        lang === 'fr'
          ? `L'adversaire a ${pawnIslandCount(afterFen, otherColor(myColor))} îlots de pions : attaque son îlot le plus avancé, c'est la cible la plus fragile.`
          : `Your opponent has ${pawnIslandCount(afterFen, otherColor(myColor))} pawn islands: attack their most advanced island, it is the most fragile target.`,
      )
    }
    if (advanced && hasBishopPair(afterFen, otherColor(myColor))) {
      pushContext(
        true,
        lang === 'fr'
          ? `L'adversaire a la paire de fous : évite d'ouvrir la position en grand, et organise l'échange d'un de ses fous pour neutraliser cet avantage.`
          : `Your opponent has the bishop pair: avoid opening the position wide, and organize the trade of one of their bishops to neutralize that advantage.`,
      )
    }
    if (contextCandidates.length < 4 && hasBishopPair(afterFen, myColor)) {
      pushContext(
        true,
        lang === 'fr'
          ? 'Tu as la paire de fous : évite d’échanger un des deux sans compensation, elle vaut en position ouverte.'
          : 'You have the bishop pair: avoid trading one without compensation, it shines in open positions.',
      )
    }
  } else if ((input.ply ?? 99) < 24) {
    if (basics && kingIsCentered(afterFen, myColor)) {
      pushContext(
        true,
        lang === 'fr'
          ? 'Ton roi est encore au centre : le roque est la priorité des priorités.'
          : 'Your king is still in the centre: castling is the top priority.',
      )
    }
    const dev = developmentCounts(afterFen)
    const devDiff = myColor === 'w' ? dev.white - dev.black : dev.black - dev.white
    if (devDiff >= 2) {
      pushContext(
        basics,
        lang === 'fr'
          ? `Tu as ${devDiff} pièces de développement d'avance : ouvre des lignes pendant que c'est ton tour de jouer.`
          : `You are ${devDiff} pieces ahead in development: open lines while it is your turn.`,
      )
    } else if (devDiff <= -2) {
      pushContext(
        basics,
        lang === 'fr'
          ? `Tu es en retard de ${Math.abs(devDiff)} pièces de développement : sors tes pièces avant d'attaquer.`
          : `You are ${Math.abs(devDiff)} pieces behind in development: bring your pieces out before attacking.`,
      )
    }
  }
  if ((input.ply ?? 99) >= 16) {
    const majority = pawnMajorityWing(afterFen, myColor)
    if (majority && advanced) {
      pushContext(
        true,
        lang === 'fr'
          ? majority === 'queenside'
            ? 'Tu as une majorité de pions à gauche : avance-la méthodiquement pour créer un pion passé pendant que l\'adversaire regarde ailleurs.'
            : 'Tu as une majorité de pions à droite : avance-la méthodiquement pour créer un pion passé pendant que l\'adversaire regarde ailleurs.'
          : majority === 'queenside'
            ? 'You have a queenside pawn majority: advance it methodically to create a passed pawn while the opponent looks elsewhere.'
            : 'You have a kingside pawn majority: advance it methodically to create a passed pawn while the opponent looks elsewhere.',
      )
    }
  }
  if ((input.ply ?? 99) >= 24 && isEndgame(afterFen)) {
    if (diff >= 3) {
      pushContext(
        true,
        lang === 'fr'
          ? 'Tu mènes en finale : le plan est simple — échange les pièces (pas les pions) et fais courir ton pion passé.'
          : 'You are ahead in the endgame: the plan is simple — trade pieces (not pawns) and run your passed pawn.',
      )
    }
    const farKing = kingFarFromCenter(afterFen, myColor)
    if (farKing) {
      pushContext(
        true,
        lang === 'fr'
          ? `Ton roi en ${farKing} reste loin du combat : en finale, c'est la pièce la plus forte — marche vers le centre, chaque coup du roi compte.`
          : `Your king on ${farKing} stays far from the action: in the endgame it is the strongest piece — walk it toward the centre, every king move counts.`,
      )
    }
    pushContext(
      true,
      lang === 'fr'
        ? 'La finale approche : active ton roi, il devient une pièce offensive à part entière.'
        : 'The endgame is near: activate your king, it becomes a full attacking piece.',
    )
  }
  const context = contextCandidates.slice(0, 4)

  const primaryMotif = facts.find((fact) => fact.motif && fact.motif !== 'goodMove')?.motif ?? facts.find((fact) => fact.motif)?.motif

  const finalFacts: ExplanationFact[] = [
    ...facts.slice(0, 6),
    ...context.map((text) => ({ text })),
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
  findOverloaded,
  findHole,
  openFileAfterCapture,
  shieldCracked,
  mobilityGap,
  pawnStructureFlaws,
  knightOnRim,
  enemyQueenUndefended,
  rookToSeventh,
  knightOnOutpost,
  winsExchange,
  passiveRook,
  bishopHomeBlocked,
  rookBattery,
  rookBehindPassedPawn,
  favorableTrade,
  findTrappedPiece,
  kingAttackersCount,
  enemyRookOnSecondRank,
  enemyMinorInHole,
  stalemateRiskMoves,
  pawnMajorityWing,
  pawnIslandCount,
  kingFarFromCenter,
  rookToOpenFile,
  minorOnStrongSquare,
  rooksConnected,
  bishopCount,
  blockedPassedPawn,
  badBishopSquare,
  kingSquareOf,
  kingNoAir,
  promotionRace,
  cheapUndefendedAttack,
  semiOpenRookFile,
}
