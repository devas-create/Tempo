// Explications de coups sans LLM : chaque phrase repose sur un fait vérifiable
// par les règles des échecs (mat raté, fourchette, prise gagnante, pièce sans
// défense, échec forcé, roque, promotion). Même principe que la vision produit :
// mesuré, jamais inventé.
import { Chess, type Square } from 'chess.js'
import type { Lang } from '../i18n'
import { winPercent } from './winPercent'

export interface ExplanationInput {
  fen: string // position avant le coup joué
  san: string // coup joué
  bestSan?: string
  bestUci?: string
  beforeCp: number // point de vue des Blancs
  afterCp: number // point de vue des Blancs
  color: 'white' | 'black'
  bestMate?: number | null // mat forcé dispo avant le coup, en coups (POV du joueur)
}

interface PlayedMove {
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
}

interface ForkTarget {
  type: string
  square: Square
}

const PIECE_NAMES = {
  fr: { q: 'dame', r: 'tour', b: 'fou', n: 'cavalier', p: 'pion', k: 'roi' },
  en: { q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn', k: 'king' },
} as const

// Articles français pour nommer les pièces dans les phrases.
const PIECE_ARTICLE = {
  fr: { q: 'la', r: 'la', b: 'le', n: 'le', p: 'le', k: 'le' },
  en: { q: 'the', r: 'the', b: 'the', n: 'the', p: 'the', k: 'the' },
} as const

const PIECE_VALUE: Record<string, number> = { q: 9, r: 5, b: 3, n: 3, p: 1, k: 0 }

const otherColor = (color: 'w' | 'b') => (color === 'w' ? 'b' : 'w')

const parseMove = (fen: string, notation: string, uci = false): PlayedMove | undefined => {
  try {
    const game = new Chess(fen)
    const move = uci
      ? game.move({ from: notation.slice(0, 2), to: notation.slice(2, 4), promotion: notation[4] || undefined })
      : game.move(notation)
    return move ?? undefined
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
const vulnerableAfter = (fen: string, played: PlayedMove): VulnerablePiece[] => {
  try {
    const after = new Chess(fen)
    const move = after.move({ from: played.from, to: played.to, promotion: played.promotion })
    if (!move) return []
    const mineColor = move.color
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
        }
      }
    }
    return found
  } catch {
    return []
  }
}

/** La pièce déplacée par `best` attaque-t-elle au moins deux pièces adverses valables ? */
const findForkTargets = (fen: string, best: PlayedMove): ForkTarget[] | null => {
  try {
    const after = new Chess(fen)
    const move = after.move({ from: best.from, to: best.to, promotion: best.promotion })
    if (!move) return null
    const mineColor = move.color
    const targets: ForkTarget[] = []
    for (const row of after.board()) {
      for (const cell of row) {
        if (!cell || cell.color === mineColor) continue
        if (after.attackers(cell.square, mineColor).includes(move.to as Square)) {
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
          after.attackers(target.square, otherColor(mineColor)).length === 0,
      )
      .sort((a, b) => PIECE_VALUE[b.type] - PIECE_VALUE[a.type])
    const valid = king && others.length >= 1 ? [king, others[0]] : others.length >= 2 ? others.slice(0, 2) : null
    if (!valid) return null
    return valid
  } catch {
    return null
  }
}

const targetLabel = (lang: Lang, target: ForkTarget) =>
  lang === 'fr'
    ? `${PIECE_ARTICLE.fr[target.type as keyof typeof PIECE_ARTICLE.fr]} ${PIECE_NAMES.fr[target.type as keyof typeof PIECE_NAMES.fr]} (${target.square})`
    : `the ${PIECE_NAMES.en[target.type as keyof typeof PIECE_NAMES.en]} (${target.square})`

export function explainMove(lang: Lang, input: ExplanationInput): string {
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

  // Coup suffisant : brève explication positive.
  if (drop < 10) {
    if (played?.san.includes('#')) {
      return lang === 'fr' ? 'Mat ! Un coup forcé, parfaitement vu.' : 'Mate! A forcing move, perfectly spotted.'
    }
    if (best && played && best.san === played.san) {
      return lang === 'fr' ? 'Exactement le coup que préfère le moteur.' : 'Exactly the engine’s move.'
    }
    if (played?.promotion) {
      return lang === 'fr' ? 'La promotion se concrétise : bon calcul.' : 'The promotion is coming: well calculated.'
    }
    if (played?.captured) {
      return lang === 'fr' ? 'Bonne prise : tu gagnes du matériel sans contrepartie.' : 'Good capture: you win material for free.'
    }
    if (played?.san.includes('+')) {
      return lang === 'fr' ? 'Bon coup forcé : l’échec met l’adversaire sous contrainte.' : 'Good forcing move: the check constrains your opponent.'
    }
    if (played?.san.startsWith('O-O')) {
      return lang === 'fr' ? 'Le roi à l’abri : c’est le bon réflexe.' : 'King sheltered: the right reflex.'
    }
    // La pièce déplacée était attaquée et l'est plus : bien joué de l'avoir sauvée.
    if (played) {
      try {
        const beforeGame = new Chess(input.fen)
        const wasAttacked = beforeGame.attackers(played.from as Square, otherColor(played.color)).length > 0
        if (wasAttacked) {
          const afterGame = new Chess(input.fen)
          afterGame.move({ from: played.from, to: played.to, promotion: played.promotion })
          const stillAttacked = afterGame.attackers(played.to as Square, otherColor(played.color)).length > 0
          if (!stillAttacked) {
            return lang === 'fr'
              ? `Bien vu : ta ${PIECE_NAMES.fr[played.piece as keyof typeof PIECE_NAMES.fr]} était attaquée, tu l’as mise en sécurité.`
              : `Well spotted: your ${PIECE_NAMES.en[played.piece as keyof typeof PIECE_NAMES.en]} was attacked and you moved it to safety.`
          }
        }
      } catch {
        // on garde l'explication générique
      }
    }
    return lang === 'fr' ? 'Coup solide : ta position ne se dégrade pas.' : 'Solid move: your position does not get worse.'
  }

  const parts: string[] = []

  // 1. Le coup joué permet à l'adversaire de mater en un coup.
  if (played) {
    try {
      const afterGame = new Chess(input.fen)
      afterGame.move({ from: played.from, to: played.to, promotion: played.promotion })
      const opponentMate = findMateInOne(afterGame.fen())
      if (opponentMate) {
        parts.push(
          lang === 'fr'
            ? `Danger : après ton coup, l’adversaire pouvait mater en un coup (${opponentMate}).`
            : `Danger: after your move, your opponent could mate in one (${opponentMate}).`,
        )
      }
    } catch {
      // la règle saute si la position est inhabituelle
    }
  }

  // 2. Mat immédiat raté.
  if (parts.length === 0 && best?.san.includes('#')) {
    parts.push(
      lang === 'fr'
        ? `Tu avais mat en un coup (${bestLabel}) : cherchais-tu les coups forcés d’abord ?`
        : `You had mate in one (${bestLabel}): did you check forcing moves first?`,
    )
  }

  // 3. Mat forcé en plusieurs coups raté.
  if (parts.length === 0 && input.bestMate && input.bestMate >= 2 && best && !best.san.includes('#')) {
    parts.push(
      lang === 'fr'
        ? `Le moteur trouvait un mat forcé en ${input.bestMate} coups (${bestLabel}).`
        : `The engine found a forced mate in ${input.bestMate} (${bestLabel}).`,
    )
  }

  // 4. Prise gagnante ignorée / 5. mauvaise cible de prise.
  if (parts.length === 0 && best?.captured && !played?.captured) {
    parts.push(
      lang === 'fr'
        ? `Il y avait une prise gagnante : ${bestLabel} prenait ${PIECE_ARTICLE.fr[best.captured as keyof typeof PIECE_ARTICLE.fr]} ${PIECE_NAMES.fr[best.captured as keyof typeof PIECE_NAMES.fr]}.`
        : `There was a winning capture: ${bestLabel} took the ${PIECE_NAMES.en[best.captured as keyof typeof PIECE_NAMES.en]}.`,
    )
  } else if (parts.length === 0 && best?.captured && played?.captured && PIECE_VALUE[best.captured] > PIECE_VALUE[played.captured]) {
    parts.push(
      lang === 'fr'
        ? `Ta prise prenait ${PIECE_ARTICLE.fr[played.captured as keyof typeof PIECE_ARTICLE.fr]} ${PIECE_NAMES.fr[played.captured as keyof typeof PIECE_ARTICLE.fr]}, mais ${bestLabel} prenait ${PIECE_ARTICLE.fr[best.captured as keyof typeof PIECE_ARTICLE.fr]} ${PIECE_NAMES.fr[best.captured as keyof typeof PIECE_ARTICLE.fr]}.`
        : `Your capture took the ${PIECE_NAMES.en[played.captured as keyof typeof PIECE_NAMES.en]}, but ${bestLabel} took the ${PIECE_NAMES.en[best.captured as keyof typeof PIECE_NAMES.en]}.`,
    )
  }

  // 6. Fourchette ratée : le meilleur coup attaquait deux pièces à la fois.
  if (parts.length === 0 && best) {
    const fork = findForkTargets(input.fen, best)
    if (fork) {
      parts.push(
        lang === 'fr'
          ? `${bestLabel} était une fourchette : ta pièce attaquait à la fois ${fork.map((target) => targetLabel(lang, target)).join(' et ')}.`
          : `${bestLabel} was a fork: your piece attacked both ${fork.map((target) => targetLabel(lang, target)).join(' and ')}.`,
      )
    }
  }

  // 7. Promotion ratée.
  if (parts.length === 0 && best?.promotion && !played?.promotion) {
    parts.push(
      lang === 'fr'
        ? `${bestLabel} promouvait ton pion : une pièce de plus, c’est souvent la victoire.`
        : `${bestLabel} promoted your pawn: one more piece often means the win.`,
    )
  }

  // 8. Coup forcé (échec) disponible.
  if (parts.length === 0 && best?.san.includes('+') && !played?.san.includes('+')) {
    parts.push(
      lang === 'fr'
        ? `${bestLabel} donnait échec : un coup forcé était à ta portée.`
        : `${bestLabel} gave check: a forcing move was available.`,
    )
  }

  // 9. Roque raté.
  if (parts.length === 0 && best?.san.startsWith('O-O') && !played?.san.startsWith('O-O')) {
    parts.push(
      lang === 'fr'
        ? `${bestLabel} mettait ton roi à l’abri.`
        : `${bestLabel} would have sheltered your king.`,
    )
  }

  // 10. Pièces devenues vulnérables après le coup joué.
  if (parts.length === 0 && played) {
    const vulnerable = vulnerableAfter(input.fen, played)
    if (vulnerable.length > 0) {
      const describe = (item: VulnerablePiece) =>
        lang === 'fr'
          ? `ta ${PIECE_NAMES.fr[item.type as keyof typeof PIECE_NAMES.fr]} en ${item.square}` +
            (item.attackerType
              ? ` (attaquée par le ${PIECE_NAMES.fr[item.attackerType as keyof typeof PIECE_NAMES.fr]} en ${item.attackerSquare})`
              : '')
          : `your ${PIECE_NAMES.en[item.type as keyof typeof PIECE_NAMES.en]} on ${item.square}` +
            (item.attackerType
              ? ` (attacked by the ${PIECE_NAMES.en[item.attackerType as keyof typeof PIECE_NAMES.en]} on ${item.attackerSquare})`
              : '')
      const queen = vulnerable.find((item) => item.type === 'q')
      if (queen) {
        parts.push(
          lang === 'fr'
            ? `Ta dame est tombée : elle est ${queen.attackerType ? `attaquée par le ${PIECE_NAMES.fr[queen.attackerType as keyof typeof PIECE_NAMES.fr]} en ${queen.attackerSquare}` : 'attaquée'} sans défense suffisante après ton coup.`
            : `Your queen is lost: it is ${queen.attackerType ? `attacked by the ${PIECE_NAMES.en[queen.attackerType as keyof typeof PIECE_NAMES.en]} on ${queen.attackerSquare}` : 'attacked'} without enough defence after your move.`,
        )
      } else {
        const list = vulnerable.slice(0, 2).map(describe).join(lang === 'fr' ? ' et ' : ' and your ')
        parts.push(
          lang === 'fr'
            ? `Après ton coup, ${list} ${vulnerable.slice(0, 2).length === 1 ? 'est' : 'sont'} attaquée${vulnerable.slice(0, 2).length === 1 ? '' : 's'} sans défense suffisante.`
            : `After your move, ${list} ${vulnerable.slice(0, 2).length === 1 ? 'is' : 'are'} attacked without enough defence.`,
        )
      }
    }
  }

  // 11. Repli : ce que le meilleur coup faisait, d'après la notation seule.
  if (parts.length === 0 && input.bestSan) {
    parts.push(
      lang === 'fr'
        ? `Le moteur préférait ${bestLabel} dans cette position.`
        : `The engine preferred ${bestLabel} in this position.`,
    )
  }

  // Quantification : toujours en dernier.
  parts.push(
    lang === 'fr'
      ? `Tu passais de ${Math.round(before)} à ${Math.round(after)} % de chances de gain.`
      : `You went from ${Math.round(before)} to ${Math.round(after)}% winning chances.`,
  )

  return parts.join(' ')
}
