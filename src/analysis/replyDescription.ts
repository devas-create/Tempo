import { Chess, type Square } from 'chess.js'
import type { Lang } from '../i18n'
import type { LineOutcome } from './claimProof'
import { PIECE_NAMES, type PieceType } from './explanationText'

const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }

/** « Pourquoi » d'une erreur, limité à ce qui se lit dans la suite calculée par le moteur. */
export function describeReply(lang: Lang, afterFen: string, me: 'w' | 'b', line: LineOutcome, taken = 0): string | null {
  const first = line.moves[0]
  if (!first) return null
  const fr = lang === 'fr'
  const name = (type: string) => PIECE_NAMES[lang][type as PieceType]
  const yours = (type: string) => (fr ? `${type === 'q' || type === 'r' ? 'ta' : 'ton'} ${name(type)}` : `your ${name(type)}`)

  let action = ''
  try {
    const chess = new Chess(afterFen)
    chess.move(first.san)
    if (chess.inCheck()) action = fr ? ' donne échec' : ' gives check'
    else if (first.captured) action = fr ? ` prend ${yours(first.captured)}` : ` takes ${yours(first.captured)}`
    else {
      // Ce que la pièce déplacée attaque et qui compte : une pièce plus forte qu'elle, ou sans défense.
      const target = chess.board().flat()
        .filter((cell) => cell && cell.color === me && cell.type !== 'k' && cell.type !== 'p'
          && chess.attackers(cell.square, first.color).includes(first.to as Square)
          && (VALUE[cell.type] > VALUE[first.piece] || chess.attackers(cell.square, me).length === 0))
        .sort((a, b) => VALUE[b!.type] - VALUE[a!.type])[0]
      if (target) action = fr ? ` attaque ${yours(target.type)} en ${target.square}` : ` attacks ${yours(target.type)} on ${target.square}`
    }
  } catch {
    return null
  }

  const sequence = line.moves.slice(0, 5).map((move) => move.san).join(', ')
  const intro = fr
    ? `L’adversaire peut répondre ${first.san}${action ? `, qui${action}` : ''}. Suite attendue : ${sequence}.`
    : `Your opponent can answer ${first.san}${action ? `, which${action}` : ''}. Expected line: ${sequence}.`
  // Le bilan part d'avant mon coup : ce que j'ai pris en le jouant compte.
  const lost = -line.gain - taken
  const outcome = line.mated === me
    ? (fr ? 'Elle finit par un mat contre toi.' : 'It ends in mate against you.')
    : lost >= 1
      ? (fr ? `Tu y perds du matériel (l’équivalent de ${lost} pion${lost > 1 ? 's' : ''}).` : `You lose material (worth ${lost} pawn${lost > 1 ? 's' : ''}).`)
      : (fr ? 'Tu n’y perds pas de matériel : l’écart est dans la position.' : 'No material is lost: the difference is positional.')
  return `${intro} ${outcome}`
}
