// Mesure de fiabilité : les détecteurs reconnaissent-ils le motif des puzzles Lichess étiquetés ?
import { Chess } from 'chess.js'
import { themesCreatedBy, type DiagnosticThemeId } from './skillDiagnostics'

/** Mats et sacrifices dépendent des données Stockfish : non mesurés ici. */
export const RELIABILITY_SAMPLE_SIZES = [10, 20, 50, 100] as const

export const EVAL_THEMES: { angle: string; id: DiagnosticThemeId; fr: string; en: string }[] = [
  { angle: 'fork', id: 'fork', fr: 'Fourchette', en: 'Fork' },
  { angle: 'pin', id: 'pin', fr: 'Clouage', en: 'Pin' },
  { angle: 'skewer', id: 'skewer', fr: 'Enfilade', en: 'Skewer' },
  { angle: 'discoveredAttack', id: 'discovered-attack', fr: 'Attaque à la découverte', en: 'Discovered attack' },
  { angle: 'doubleCheck', id: 'double-check', fr: 'Échec double', en: 'Double check' },
  { angle: 'promotion', id: 'promotion', fr: 'Promotion', en: 'Promotion' },
  { angle: 'trappedPiece', id: 'trapped-piece', fr: 'Pièce enfermée', en: 'Trapped piece' },
  { angle: 'quietMove', id: 'quiet-move', fr: 'Coup silencieux', en: 'Quiet move' },
  { angle: 'attraction', id: 'attraction', fr: 'Attraction', en: 'Decoy' },
  { angle: 'deflection', id: 'deflection', fr: 'Déviation', en: 'Deflection' },
]

/**
 * Thèmes détectés dans la solution d'un puzzle Lichess. Lichess étiquette le puzzle
 * entier : le motif caractéristique peut se situer à n'importe quel coup du camp qui
 * résout (pas seulement le premier). On rejoue donc la solution et on cherche le thème
 * sur chaque coup de ce camp. La solution forcée d'un puzzle validé par Lichess sert
 * de preuve : la preuve causale par bilan matériel (motifProven, conçue pour des
 * variantes de moteur en parties réelles, souvent tronquées) ne s'applique pas ici.
 */
export function detectedInPuzzle(fen: string, solution: string[]): Set<DiagnosticThemeId> {
  const themes = new Set<DiagnosticThemeId>()
  const position = new Chess(fen)
  for (let index = 0; index < solution.length; index += 1) {
    const uci = solution[index]
    if (index % 2 === 0) {
      for (const id of themesCreatedBy(position.fen(), uci)) themes.add(id)
    }
    try {
      const move = position.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || undefined })
      if (!move) break
    } catch {
      break
    }
  }
  return themes
}
