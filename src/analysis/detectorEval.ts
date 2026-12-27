// Mesure de fiabilité : les détecteurs reconnaissent-ils le motif des puzzles Lichess étiquetés ?
import { Chess } from 'chess.js'
import { detectSkillDiagnostics, type DiagnosticThemeId } from './skillDiagnostics'

/** Mats et sacrifices dépendent des données Stockfish : non mesurés ici. */
export const RELIABILITY_SAMPLE_SIZES = [20, 50, 100] as const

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

/** Motifs que Tempo compterait « manqués » si le joueur ratait la solution de ce puzzle. */
export function detectedInPuzzle(fen: string, solution: string[]): Set<DiagnosticThemeId> {
  const position = new Chess(fen)
  const other = position.moves({ verbose: true }).find((m) => m.from + m.to + (m.promotion ?? '') !== solution[0])
  if (!other) return new Set()
  const color = position.turn() === 'w' ? 'white' : 'black'
  const sign = color === 'white' ? 1 : -1
  // Occasion manquée simulée : un autre coup est joué et l'avantage disparaît.
  const result = detectSkillDiagnostics([{
    id: 'eval', opponent: '', color, result: 'loss', date: '2026-01-01', url: '', timeClass: 'rapid', errors: [],
    moves: [{
      ply: 0, san: other.san, fen, playedUci: other.from + other.to + (other.promotion ?? ''),
      bestUci: solution[0], bestPv: solution, beforeCp: 500 * sign, afterCp: -500 * sign,
    }],
  }])
  return new Set(result.filter((item) => item.missed > 0).map((item) => item.themeId))
}
