/**
 * Référentiel pédagogique Tempo.
 *
 * Ce catalogue décrit ce que Tempo souhaite observer. Il ne prétend pas que
 * chaque thème est déjà détecté dans les parties : detection indique la
 * méthode nécessaire, availability indique l'état réel de l'implémentation.
 */
export type SkillFamily =
  | 'tactics'
  | 'defense'
  | 'attack'
  | 'position'
  | 'endgames'
  | 'conversion'
  | 'opening'

export type DetectionMethod =
  | 'engine_and_board' // variante Stockfish + vérification de la géométrie de l'échiquier
  | 'board_pattern' // motif reconnaissable dans la position
  | 'phase_context' // contexte de la partie et matériel restant
  | 'sequence' // nécessite plusieurs coups ou une séquence
  | 'human_review' // difficile à conclure automatiquement avec fiabilité

export type ThemeAvailability = 'planned' | 'partial' | 'implemented'

export interface SkillTheme {
  id: string
  family: SkillFamily
  label: { fr: string; en: string }
  description: { fr: string; en: string }
  detection: DetectionMethod
  availability: ThemeAvailability
}

export const skillFamilies: { id: SkillFamily; label: { fr: string; en: string } }[] = [
  { id: 'tactics', label: { fr: 'Tactique', en: 'Tactics' } },
  { id: 'defense', label: { fr: 'Défense', en: 'Defense' } },
  { id: 'attack', label: { fr: 'Attaque', en: 'Attack' } },
  { id: 'position', label: { fr: 'Jeu positionnel', en: 'Positional play' } },
  { id: 'endgames', label: { fr: 'Finales', en: 'Endgames' } },
  { id: 'conversion', label: { fr: 'Conversion', en: 'Conversion' } },
  { id: 'opening', label: { fr: 'Ouverture', en: 'Opening' } },
]

export const skillThemes: SkillTheme[] = [
  { id: 'fork', family: 'tactics', label: { fr: 'Fourchette', en: 'Fork' }, description: { fr: 'Une pièce crée plusieurs menaces simultanées.', en: 'One piece creates multiple simultaneous threats.' }, detection: 'engine_and_board', availability: 'implemented' },
  { id: 'pin', family: 'tactics', label: { fr: 'Clouage', en: 'Pin' }, description: { fr: 'Une pièce est immobilisée par une menace derrière elle.', en: 'A piece is constrained by a more valuable target behind it.' }, detection: 'board_pattern', availability: 'partial' },
  { id: 'skewer', family: 'tactics', label: { fr: 'Enfilade', en: 'Skewer' }, description: { fr: 'Une pièce de valeur est attaquée et découvre une cible derrière elle.', en: 'A valuable piece is attacked and exposes a target behind it.' }, detection: 'board_pattern', availability: 'partial' },
  { id: 'discovered-attack', family: 'tactics', label: { fr: 'Attaque à la découverte', en: 'Discovered attack' }, description: { fr: 'Le déplacement d’une pièce révèle une attaque d’une autre pièce.', en: 'Moving one piece reveals an attack from another.' }, detection: 'board_pattern', availability: 'partial' },
  { id: 'double-check', family: 'tactics', label: { fr: 'Échec double', en: 'Double check' }, description: { fr: 'Deux pièces donnent échec simultanément.', en: 'Two pieces give check simultaneously.' }, detection: 'board_pattern', availability: 'partial' },
  { id: 'deflection', family: 'tactics', label: { fr: 'Déviation', en: 'Deflection' }, description: { fr: 'Une pièce est forcée de quitter une case ou une fonction défensive.', en: 'A piece is forced away from a square or defensive duty.' }, detection: 'engine_and_board', availability: 'planned' },
  { id: 'attraction', family: 'tactics', label: { fr: 'Attraction', en: 'Decoy' }, description: { fr: 'Une pièce est attirée vers une case où elle devient vulnérable.', en: 'A piece is lured to a square where it becomes vulnerable.' }, detection: 'engine_and_board', availability: 'planned' },
  { id: 'sacrifice', family: 'tactics', label: { fr: 'Sacrifice', en: 'Sacrifice' }, description: { fr: 'Du matériel est volontairement investi pour obtenir un avantage concret.', en: 'Material is deliberately invested for a concrete advantage.' }, detection: 'engine_and_board', availability: 'planned' },
  { id: 'quiet-move', family: 'tactics', label: { fr: 'Coup silencieux', en: 'Quiet move' }, description: { fr: 'Un coup non-forçant crée une menace ou améliore fortement la position.', en: 'A non-checking, non-capturing move creates a threat or improves the position.' }, detection: 'engine_and_board', availability: 'planned' },
  { id: 'trapped-piece', family: 'defense', label: { fr: 'Pièce enfermée', en: 'Trapped piece' }, description: { fr: 'Une pièce ne dispose plus de retraite sûre.', en: 'A piece has no safe retreat.' }, detection: 'engine_and_board', availability: 'planned' },
  { id: 'hanging-piece', family: 'defense', label: { fr: 'Pièce en prise', en: 'Hanging piece' }, description: { fr: 'Une pièce devient attaquée sans défense suffisante après un coup.', en: 'A piece becomes attacked without sufficient defense after a move.' }, detection: 'engine_and_board', availability: 'partial' },
  { id: 'defensive-move', family: 'defense', label: { fr: 'Coup défensif', en: 'Defensive move' }, description: { fr: 'Un coup pare une menace importante ou renforce une défense nécessaire.', en: 'A move parries a major threat or supplies a necessary defense.' }, detection: 'engine_and_board', availability: 'planned' },
  { id: 'king-exposure', family: 'defense', label: { fr: 'Roi exposé', en: 'Exposed king' }, description: { fr: 'Le roi devient vulnérable aux échecs et aux attaques.', en: 'The king becomes vulnerable to checks and attacks.' }, detection: 'engine_and_board', availability: 'partial' },
  { id: 'advanced-pawn', family: 'position', label: { fr: 'Pion avancé', en: 'Advanced pawn' }, description: { fr: 'Un pion gagne de l’espace ou devient une menace de promotion.', en: 'A pawn gains space or becomes a promotion threat.' }, detection: 'board_pattern', availability: 'planned' },
  { id: 'pawn-structure', family: 'position', label: { fr: 'Structure de pions', en: 'Pawn structure' }, description: { fr: 'Pions isolés, doublés, arriérés ou faiblesse de cases.', en: 'Isolated, doubled, backward pawns or weak squares.' }, detection: 'board_pattern', availability: 'planned' },
  { id: 'king-attack', family: 'attack', label: { fr: 'Attaque du roque', en: 'Kingside attack' }, description: { fr: 'Coordination des pièces pour attaquer le roi sur son aile.', en: 'Piece coordination to attack the king on the kingside.' }, detection: 'sequence', availability: 'planned' },
  { id: 'mate', family: 'attack', label: { fr: 'Mat', en: 'Checkmate' }, description: { fr: 'Réalisation ou occasion manquée de mat.', en: 'Delivering or missing a checkmate opportunity.' }, detection: 'engine_and_board', availability: 'partial' },
  { id: 'pawn-endgame', family: 'endgames', label: { fr: 'Finale de pions', en: 'Pawn endgame' }, description: { fr: 'Technique de roi, opposition, zugzwang et course de pions.', en: 'King technique, opposition, zugzwang and pawn races.' }, detection: 'phase_context', availability: 'planned' },
  { id: 'rook-endgame', family: 'endgames', label: { fr: 'Finale de tours', en: 'Rook endgame' }, description: { fr: 'Activité de la tour, roi, pions et positions théoriques.', en: 'Rook activity, king activity, pawns and theoretical positions.' }, detection: 'phase_context', availability: 'planned' },
  { id: 'promotion', family: 'conversion', label: { fr: 'Promotion', en: 'Promotion' }, description: { fr: 'Créer, empêcher ou calculer une promotion de pion.', en: 'Creating, preventing or calculating a pawn promotion.' }, detection: 'board_pattern', availability: 'partial' },
  { id: 'zugzwang', family: 'endgames', label: { fr: 'Zugzwang', en: 'Zugzwang' }, description: { fr: 'Toute obligation de jouer détériore la position.', en: 'Any obligation to move worsens the position.' }, detection: 'engine_and_board', availability: 'planned' },
  { id: 'opening-development', family: 'opening', label: { fr: 'Développement', en: 'Development' }, description: { fr: 'Sortie efficace des pièces et mise en sécurité du roi.', en: 'Efficient piece development and king safety.' }, detection: 'phase_context', availability: 'planned' },
]

export function getThemesByFamily(family: SkillFamily): SkillTheme[] {
  return skillThemes.filter((theme) => theme.family === family)
}

export function getSkillTheme(id: string): SkillTheme | undefined {
  return skillThemes.find((theme) => theme.id === id)
}
