// Explications de coups sans LLM : chaque phrase repose sur un fait vérifiable
// par les règles des échecs (mat raté, prise gagnante, pièce sans défense,
// échec forcé, roque). Même principe que la vision produit : mesuré, jamais inventé.
import { Chess } from 'chess.js'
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
}

const PIECE_NAMES = {
  fr: { q: 'dame', r: 'tour', b: 'fou', n: 'cavalier', p: 'pion', k: 'roi' },
  en: { q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn', k: 'king' },
} as const

const PIECE_VALUE: Record<string, number> = { q: 9, r: 5, b: 3, n: 3, p: 1, k: 0 }

const parseMove = (fen: string, notation: string, uci = false) => {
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

/** Pièces du camp `mineColor` attaquées par l'adversaire sans défense suffisante après le coup. */
const newlyVulnerable = (
  fen: string,
  played: { from: string; to: string; promotion?: string },
  lang: Lang,
): string[] => {
  const squarePreposition = lang === 'fr' ? 'en' : 'on'
  try {
    const after = new Chess(fen)
    const move = after.move({ from: played.from, to: played.to, promotion: played.promotion })
    if (!move) return []
    const mineColor = move.color
    const theirColor = mineColor === 'w' ? 'b' : 'w'
    const found: string[] = []
    for (const row of after.board()) {
      for (const cell of row) {
        if (!cell || cell.color !== mineColor || cell.type === 'k') continue
        const attackers = after.attackers(cell.square, theirColor)
        if (attackers.length === 0) continue
        const defenders = after.attackers(cell.square, mineColor)
        if (defenders.length === 0) {
          found.push(`${PIECE_NAMES[lang][cell.type]} ${squarePreposition} ${cell.square}`)
          continue
        }
        const cheapest = Math.min(...attackers.map((square) => PIECE_VALUE[after.get(square)?.type ?? 'p'] ?? 0))
        if (cheapest < PIECE_VALUE[cell.type]) found.push(`${PIECE_NAMES[lang][cell.type]} ${squarePreposition} ${cell.square}`)
      }
    }
    return found
  } catch {
    return []
  }
}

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
  const bestLabel = input.bestSan ?? input.bestUci ?? ''

  // Coup suffisant : brève explication positive.
  if (drop < 10) {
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
    return lang === 'fr' ? 'Coup solide : ta position ne se dégrade pas.' : 'Solid move: your position does not get worse.'
  }

  const parts: string[] = []

  // 1. Mat immédiat raté.
  if (best?.san.includes('#')) {
    parts.push(
      lang === 'fr'
        ? `Tu avais mat en un coup (${bestLabel}) : cherchais-tu les coups forcés d’abord ?`
        : `You had mate in one (${bestLabel}): did you check forcing moves first?`,
    )
  } else if (best?.captured && !played?.captured) {
    // 2. Prise gagnante ignorée.
    parts.push(
      lang === 'fr'
        ? `Il y avait une prise gagnante : ${bestLabel} prenait ${PIECE_NAMES[lang][best.captured]}.`
        : `There was a winning capture: ${bestLabel} took the ${PIECE_NAMES[lang][best.captured]}.`,
    )
  } else if (best?.captured && played?.captured && PIECE_VALUE[best.captured] > PIECE_VALUE[played.captured]) {
    // 3. Mauvaise cible de prise.
    parts.push(
      lang === 'fr'
        ? `Ta prise prenait ${PIECE_NAMES[lang][played.captured]}, mais ${bestLabel} prenait ${PIECE_NAMES[lang][best.captured]}.`
        : `Your capture took the ${PIECE_NAMES[lang][played.captured]}, but ${bestLabel} took the ${PIECE_NAMES[lang][best.captured]}.`,
    )
  } else if (best?.san.includes('+') && !played?.san.includes('+')) {
    // 4. Coup forcé disponible.
    parts.push(
      lang === 'fr'
        ? `${bestLabel} donnait échec : un coup forcé était à ta portée.`
        : `${bestLabel} gave check: a forcing move was available.`,
    )
  } else if (best?.san.startsWith('O-O') && !played?.san.startsWith('O-O')) {
    parts.push(
      lang === 'fr'
        ? `${bestLabel} mettait ton roi à l’abri.`
        : `${bestLabel} would have sheltered your king.`,
    )
  }

  // 5. Pièces devenues vulnérables après le coup joué.
  if (played) {
    const vulnerable = newlyVulnerable(input.fen, played, lang)
    if (vulnerable.length > 0) {
      parts.push(
        lang === 'fr'
          ? `Après ton coup, ${vulnerable.slice(0, 2).join(' et ')} ${vulnerable.length === 1 ? 'est attaqué' : 'sont attaqués'} sans défense suffisante.`
          : `After your move, your ${vulnerable.slice(0, 2).join(' and your ')} ${vulnerable.length === 1 ? 'is' : 'are'} attacked without enough defence.`,
      )
    }
  }

  // 6. Repli : ce que le meilleur coup faisait, d'après la notation seule.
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
