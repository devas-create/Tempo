import { Chess, type Color, type Move, type Square } from 'chess.js'

/**
 * Détecteurs de motifs tactiques « sûrs » : ils s'appuient sur chess.js pour valider le coup,
 * puis comparent la position avant/après pour ne retenir que ce que le coup CRÉE.
 * Ce sont des indices géométriques, pas des preuves de gain forcé.
 */

const VALUES: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 }

/** Valeur d'une pièce pour comparer les échanges (le roi vaut « beaucoup » : on ne l'échange pas). */
export function value(type: string): number {
  return VALUES[type] ?? 0
}

function other(color: Color): Color {
  return color === 'w' ? 'b' : 'w'
}

export interface MoveContext {
  /** Position avant le coup. Ne pas la modifier : elle est partagée entre les détecteurs. */
  before: Chess
  /** Position après le coup. Ne pas la modifier non plus. */
  after: Chess
  moved: Move
  from: Square
  to: Square
  color: Color
}

// Tous les détecteurs analysent le même coup l'un après l'autre : on ne construit les positions qu'une fois.
// (Reconstruire la position à chaque détecteur rendait l'analyse de 200 parties près de 10 fois plus lente.)
const CONTEXT_CACHE_SIZE = 16
const contextCache = new Map<string, MoveContext | null>()

/** Joue un coup UCI sur une position et renvoie les positions avant/après, ou null si le coup est illégal. */
export function playUci(fen: string, uci?: string): MoveContext | null {
  // Refuser les UCI mal formés au lieu d'ignorer silencieusement les caractères en trop.
  // Une promotion est représentée par exactement un suffixe q, r, b ou n.
  if (!uci || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) return null
  const key = fen + '|' + uci
  const cached = contextCache.get(key)
  if (cached !== undefined) return cached

  let context: MoveContext | null = null
  try {
    const before = new Chess(fen)
    const after = new Chess(fen)
    const from = uci.slice(0, 2) as Square
    const to = uci.slice(2, 4) as Square
    const moved = after.move({ from, to, promotion: uci[4] })
    context = { before, after, moved, from, to, color: moved.color }
  } catch {
    context = null // coup ou position illégale
  }
  if (contextCache.size >= CONTEXT_CACHE_SIZE) contextCache.delete(contextCache.keys().next().value as string)
  contextCache.set(key, context)
  return context
}

/**
 * Une pièce est « en sécurité » si l'adversaire ne peut pas la prendre en gagnant du matériel :
 * pas attaquée, ou défendue et attaquée seulement par des pièces de valeur au moins égale.
 */
export function isSafe(position: Chess, square: Square, color: Color): boolean {
  const attackers = position.attackers(square, other(color))
  if (attackers.length === 0) return true
  const defenders = position.attackers(square, color)
  if (defenders.length === 0) return false
  // Plusieurs attaquants peuvent échanger successivement contre un seul défenseur.
  // Sans analyse complète des échanges, on refuse ce cas plutôt que de déclarer la pièce sûre.
  if (attackers.length > defenders.length) return false
  const piece = position.get(square)
  if (!piece) return true
  const cheapest = Math.min(...attackers.map((sq) => value(position.get(sq)?.type ?? 'k')))
  return cheapest >= value(piece.type)
}

/** Le coup donne mat. */
export function detectMateAfterMove(fen: string, uci?: string): boolean {
  const played = playUci(fen, uci)
  return !!played && played.after.isCheckmate()
}

/** Le coup est une promotion de pion. */
export function detectPromotionAfterMove(fen: string, uci?: string): boolean {
  if (!uci || uci.length < 5) return false
  const played = playUci(fen, uci)
  return !!played && played.moved.piece === 'p' && !!played.moved.promotion
}

export interface DiscoveredAttackCandidate {
  moveUci: string
  /** Cases des pièces qui attaquent grâce au coup (hors pièce jouée). */
  attackers: string[]
  /** Cases des pièces adverses ainsi attaquées (roi = échec à la découverte). */
  targets: string[]
}

/**
 * Attaque à la découverte : en bougeant, la pièce libère la ligne d'une autre pièce
 * (tour, fou, dame) qui attaque désormais une cible importante qu'elle n'attaquait pas avant :
 * roi (échec à la découverte), dame, tour, ou pièce non défendue.
 */
export function detectDiscoveredAttackAfterMove(fen: string, uci?: string): DiscoveredAttackCandidate | null {
  const played = playUci(fen, uci)
  if (!played) return null
  const { before, after, to, color } = played
  const enemy = other(color)

  const attackers = new Set<string>()
  const targets: string[] = []
  for (const row of after.board()) {
    for (const piece of row) {
      if (!piece || piece.color !== enemy) continue
      if (before.attackers(piece.square, color).length > 0) continue // déjà attaquée avant le coup
      const fresh = after.attackers(piece.square, color).filter((sq) => sq !== to)
      if (fresh.length === 0) continue
      const important =
        piece.type === 'k' ||
        value(piece.type) >= 5 ||
        (value(piece.type) >= 3 && after.attackers(piece.square, enemy).length === 0)
      if (!important) continue
      fresh.forEach((sq) => attackers.add(sq))
      targets.push(piece.square)
    }
  }
  if (targets.length === 0) return null
  return { moveUci: uci!.slice(0, 4) + (uci![4] ?? ''), attackers: [...attackers], targets }
}

export interface SkewerCandidate {
  moveUci: string
  slider: string
  /** Pièce de valeur attaquée en premier (souvent le roi : échec). */
  front: string
  /** Pièce qui se trouve derrière elle et sera gagnée si la première s'écarte. */
  back: string
}

interface SkewerGeometry {
  slider: Square
  front: Square
  back: Square
}

const DIRECTIONS: readonly (readonly [number, number])[] = [
  [-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1],
]

function squareName(row: number, file: number): Square {
  return (String.fromCharCode(97 + file) + String(8 - row)) as Square
}

function nextPieceOnLine(board: ReturnType<Chess['board']>, row: number, file: number, dr: number, df: number) {
  let r = row + dr
  let f = file + df
  while (r >= 0 && r < 8 && f >= 0 && f < 8) {
    const piece = board[r][f]
    if (piece) return { row: r, file: f, piece }
    r += dr
    f += df
  }
  return null
}

function findSkewers(position: Chess, color: Color): SkewerGeometry[] {
  const board = position.board()
  const enemy = other(color)
  const found: SkewerGeometry[] = []
  for (let row = 0; row < 8; row++) {
    for (let file = 0; file < 8; file++) {
      const slider = board[row][file]
      if (!slider || slider.color !== color || !'bqr'.includes(slider.type)) continue
      for (const [dr, df] of DIRECTIONS) {
        const diagonal = dr !== 0 && df !== 0
        if (slider.type === 'b' && !diagonal) continue
        if (slider.type === 'r' && diagonal) continue
        const first = nextPieceOnLine(board, row, file, dr, df)
        if (!first || first.piece.color !== enemy) continue
        const second = nextPieceOnLine(board, first.row, first.file, dr, df)
        if (!second || second.piece.color !== enemy || second.piece.type === 'k') continue // roi derrière = clouage
        const frontValue = value(first.piece.type)
        const backValue = value(second.piece.type)
        if (frontValue < 5 || backValue < 3 || frontValue <= backValue) continue
        found.push({
          slider: squareName(row, file),
          front: squareName(first.row, first.file),
          back: squareName(second.row, second.file),
        })
      }
    }
  }
  return found
}

/**
 * Enfilade créée par le coup : une pièce de valeur (roi, dame, tour) est attaquée sur une ligne,
 * avec derrière elle une pièce moins chère qu'aucune autre pièce ne défend. Si la première s'écarte,
 * la seconde est perdue. Le coup doit laisser la pièce qui attaque en sécurité.
 */
export function detectSkewerAfterMove(fen: string, uci?: string): SkewerCandidate | null {
  const played = playUci(fen, uci)
  if (!played) return null
  const { before, after, color } = played
  const enemy = other(color)

  const key = (s: SkewerGeometry) => `${s.slider}>${s.front}>${s.back}`
  const existing = new Set(findSkewers(before, color).map(key))

  for (const skewer of findSkewers(after, color)) {
    if (existing.has(key(skewer))) continue
    // Enfilade par échec : le roi adverse est la pièce de devant, forcé de bouger
    // par l'échec. Même défendue, la pièce derrière lui est le gain naturel du coup.
    const frontIsKing = after.get(skewer.front)?.type === 'k'
    const defenders = after.attackers(skewer.back, enemy).filter((sq) => sq !== skewer.front)
    if (defenders.length > 0 && !frontIsKing) continue
    if (!isSafe(after, skewer.slider, color)) continue
    return { moveUci: uci!.slice(0, 4) + (uci![4] ?? ''), ...skewer }
  }
  return null
}
