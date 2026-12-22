// Couche « coach » : phrases modèles aujourd'hui, LLM demain.
// Les pages n'appellent que ces fonctions : brancher un LLM ne change rien ailleurs.
import type { Lang } from './i18n'
import type { Tone } from './settings'
import type { ErrorCategory } from './chess/parse'

export interface CoachInput {
  category: ErrorCategory
  played: string
  best?: string
  lossPct: number
}

const T: Record<Lang, Record<Tone, string>> = {
  fr: {
    kind: "Pas de souci, ça arrive : {played} t'a coûté {loss} % de chances. {best}Un coup d'œil à ce que ton adversaire menace avant de jouer t'aidera.",
    direct: '{played} te coûte {loss} % de chances. {best}Vérifie les menaces avant de jouer.',
    tech: 'Après {played}, tes chances de gain baissent de {loss} points. {best}',
    friend: 'Aïe, {played} ça fait mal : −{loss} % ! {best}On regarde ça ensemble.',
  },
  en: {
    kind: 'No worries, it happens: {played} cost you {loss}% of winning chances. {best}A quick look at what your opponent threatens before moving will help.',
    direct: '{played} costs you {loss}% of winning chances. {best}Check threats before you move.',
    tech: 'After {played}, your winning chances drop by {loss} points. {best}',
    friend: 'Ouch, {played} hurts: −{loss}%! {best}Let us look at it together.',
  },
}

/** Décrit uniquement les propriétés tactiques explicitement visibles dans la notation SAN. */
export function bestMoveHint(lang: Lang, best?: string): string {
  if (!best) return ''
  if (best.includes('#')) {
    return lang === 'fr'
      ? `Le meilleur coup (${best}) donnait échec et mat : il fallait chercher les coups forcés.`
      : `The best move (${best}) delivered checkmate: look for forcing moves first.`
  }
  if (best.includes('+')) {
    return lang === 'fr'
      ? `Le meilleur coup (${best}) donnait échec : une menace forcée était disponible.`
      : `The best move (${best}) gave check: a forcing threat was available.`
  }
  if (best.includes('x')) {
    return lang === 'fr'
      ? `Le meilleur coup (${best}) gagnait du matériel par une prise immédiate.`
      : `The best move (${best}) won material with an immediate capture.`
  }
  if (best.startsWith('O-O')) {
    return lang === 'fr'
      ? `Le meilleur coup (${best}) mettait le roi à l'abri par le roque.`
      : `The best move (${best}) sheltered the king by castling.`
  }
  return lang === 'fr' ? `Le moteur préférait ${best} dans cette position.` : `The engine preferred ${best} in this position.`
}

export function coachLine(lang: Lang, tone: Tone, i: CoachInput): string {
  const best = i.best ? bestMoveHint(lang, i.best) + ' ' : ''
  return T[lang][tone]
    .replace('{played}', i.played)
    .replace('{loss}', String(i.lossPct))
    .replace('{best}', best)
    .trim()
}
