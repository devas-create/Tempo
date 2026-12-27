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
  { id: 'sacrifice', family: 'tactics', label: { fr: 'Sacrifice', en: 'Sacrifice' }, description: { fr: 'Du matériel est volontairement investi pour obtenir un avantage concret.', en: 'Material is deliberately invested for a concrete advantage.' }, detection: 'engine_and_board', availability: 'partial' },
  { id: 'quiet-move', family: 'tactics', label: { fr: 'Coup silencieux', en: 'Quiet move' }, description: { fr: 'Un coup non-forçant crée une menace ou améliore fortement la position.', en: 'A non-checking, non-capturing move creates a threat or improves the position.' }, detection: 'engine_and_board', availability: 'partial' },
  { id: 'overload', family: 'tactics', label: { fr: 'Pièce surchargée', en: 'Overloaded piece' }, description: { fr: 'Une pièce défend plusieurs cibles attaquées à la fois.', en: 'A piece defends several attacked targets at once.' }, detection: 'engine_and_board', availability: 'partial' },
  { id: 'trapped-piece', family: 'defense', label: { fr: 'Pièce enfermée', en: 'Trapped piece' }, description: { fr: 'Une pièce ne dispose plus de retraite sûre.', en: 'A piece has no safe retreat.' }, detection: 'engine_and_board', availability: 'partial' },
  { id: 'hanging-piece', family: 'defense', label: { fr: 'Pièce en prise', en: 'Hanging piece' }, description: { fr: 'Une pièce devient attaquée sans défense suffisante après un coup.', en: 'A piece becomes attacked without sufficient defense after a move.' }, detection: 'engine_and_board', availability: 'partial' },
  { id: 'defensive-move', family: 'defense', label: { fr: 'Coup défensif', en: 'Defensive move' }, description: { fr: 'Un coup pare une menace importante ou renforce une défense nécessaire.', en: 'A move parries a major threat or supplies a necessary defense.' }, detection: 'engine_and_board', availability: 'planned' },
  { id: 'king-exposure', family: 'defense', label: { fr: 'Roi exposé', en: 'Exposed king' }, description: { fr: 'Le roi devient vulnérable aux échecs et aux attaques.', en: 'The king becomes vulnerable to checks and attacks.' }, detection: 'engine_and_board', availability: 'partial' },
  { id: 'advanced-pawn', family: 'position', label: { fr: 'Pion avancé', en: 'Advanced pawn' }, description: { fr: 'Un pion gagne de l’espace ou devient une menace de promotion.', en: 'A pawn gains space or becomes a promotion threat.' }, detection: 'board_pattern', availability: 'planned' },
  { id: 'pawn-structure', family: 'position', label: { fr: 'Structure de pions', en: 'Pawn structure' }, description: { fr: 'Pions isolés, doublés, arriérés ou faiblesse de cases.', en: 'Isolated, doubled, backward pawns or weak squares.' }, detection: 'board_pattern', availability: 'planned' },
  { id: 'king-attack', family: 'attack', label: { fr: 'Attaque du roque', en: 'Kingside attack' }, description: { fr: 'Coordination des pièces pour attaquer le roi sur son aile.', en: 'Piece coordination to attack the king on the kingside.' }, detection: 'sequence', availability: 'planned' },
  { id: 'mate', family: 'attack', label: { fr: 'Mat', en: 'Checkmate' }, description: { fr: 'Réalisation ou occasion manquée de mat.', en: 'Delivering or missing a checkmate opportunity.' }, detection: 'engine_and_board', availability: 'partial' },
  { id: 'pawn-endgame', family: 'endgames', label: { fr: 'Finale de pions', en: 'Pawn endgame' }, description: { fr: 'Technique de roi, opposition, zugzwang et course de pions.', en: 'King technique, opposition, zugzwang and pawn races.' }, detection: 'phase_context', availability: 'partial' },
  { id: 'rook-endgame', family: 'endgames', label: { fr: 'Finale de tours', en: 'Rook endgame' }, description: { fr: 'Activité de la tour, roi, pions et positions théoriques.', en: 'Rook activity, king activity, pawns and theoretical positions.' }, detection: 'phase_context', availability: 'partial' },
  { id: 'promotion', family: 'conversion', label: { fr: 'Promotion', en: 'Promotion' }, description: { fr: 'Créer, empêcher ou calculer une promotion de pion.', en: 'Creating, preventing or calculating a pawn promotion.' }, detection: 'board_pattern', availability: 'partial' },
  { id: 'zugzwang', family: 'endgames', label: { fr: 'Zugzwang', en: 'Zugzwang' }, description: { fr: 'Toute obligation de jouer détériore la position.', en: 'Any obligation to move worsens the position.' }, detection: 'engine_and_board', availability: 'planned' },
  { id: 'opening-development', family: 'opening', label: { fr: 'Développement', en: 'Development' }, description: { fr: 'Sortie efficace des pièces et mise en sécurité du roi.', en: 'Efficient piece development and king safety.' }, detection: 'phase_context', availability: 'planned' },
  // Finales : sous-types et techniques distincts. Tous restent planifiés tant qu'un détecteur dédié n'est pas validé.
  { id: 'bishop-endgame', family: 'endgames', label: { fr: 'Finale de fous', en: 'Bishop endgame' }, description: { fr: 'Finale avec fous : activité, bonnes et mauvaises diagonales, pions sur la bonne couleur.', en: 'Bishop endgames: activity, good and bad bishops, and pawn-color complexes.' }, detection: 'phase_context', availability: 'partial' },
  { id: 'knight-endgame', family: 'endgames', label: { fr: 'Finale de cavaliers', en: 'Knight endgame' }, description: { fr: 'Finale avec cavaliers : avant-postes, pions faibles et activité du roi.', en: 'Knight endgames: outposts, weak pawns, and king activity.' }, detection: 'phase_context', availability: 'partial' },
  { id: 'queen-endgame', family: 'endgames', label: { fr: 'Finale de dames', en: 'Queen endgame' }, description: { fr: 'Finale avec dames : sécurité du roi, échecs perpétuels et activité.', en: 'Queen endgames: king safety, perpetual checks, and activity.' }, detection: 'phase_context', availability: 'partial' },
  { id: 'rook-and-pawn-endgame', family: 'endgames', label: { fr: 'Finale tour et pions', en: 'Rook-and-pawn endgame' }, description: { fr: 'Finale de tours avec pions : activité des tours, roi et pions passés.', en: 'Rook-and-pawn endings: rook activity, king activity, and passed pawns.' }, detection: 'phase_context', availability: 'planned' },
  { id: 'opposite-colored-bishops', family: 'endgames', label: { fr: 'Fous de couleurs opposées', en: 'Opposite-colored bishops' }, description: { fr: 'Détection matérielle d’un fou par camp sur des couleurs opposées ; aucune conclusion automatique sur le résultat.', en: 'Material detection of one bishop per side on opposite colors; no automatic conclusion about the result.' }, detection: 'board_pattern', availability: 'partial' },
  { id: 'opposition', family: 'endgames', label: { fr: 'Opposition des rois', en: 'King opposition' }, description: { fr: 'Prise ou perte de l’opposition dans les finales de pions.', en: 'Gaining or losing the opposition in pawn endings.' }, detection: 'board_pattern', availability: 'partial' },
  { id: 'king-activity', family: 'endgames', label: { fr: 'Activité du roi', en: 'King activity' }, description: { fr: 'Centralisation, pénétration et activité du roi en finale.', en: 'King centralization, penetration, and activity in the endgame.' }, detection: 'phase_context', availability: 'partial' },
  { id: 'rook-activity', family: 'endgames', label: { fr: 'Activité de la tour', en: 'Rook activity' }, description: { fr: 'Tour active, derrière le pion passé, sur une rangée ou une colonne utile.', en: 'Active rook placement behind passed pawns and on useful files or ranks.' }, detection: 'phase_context', availability: 'planned' },
  { id: 'pawn-race', family: 'endgames', label: { fr: 'Course de pions', en: 'Pawn race' }, description: { fr: 'Calcul des temps de promotion et des possibilités d’arrêt des pions.', en: 'Calculation of promotion races and pawn-stopping resources.' }, detection: 'engine_and_board', availability: 'planned' },
  { id: 'fortress', family: 'endgames', label: { fr: 'Forteresse', en: 'Fortress' }, description: { fr: 'Structure défensive qui empêche concrètement le camp adverse de progresser.', en: 'A defensive setup that concretely prevents the opponent from making progress.' }, detection: 'engine_and_board', availability: 'planned' },
  { id: 'theoretical-endgame', family: 'endgames', label: { fr: 'Finale théorique', en: 'Theoretical endgame' }, description: { fr: 'Position dont le résultat dépend d’une connaissance théorique vérifiable.', en: 'A position whose result depends on verifiable endgame theory.' }, detection: 'human_review', availability: 'planned' },
  { id: 'king-centralization', family: 'conversion', label: { fr: 'Centralisation du roi', en: 'King centralization' }, description: { fr: 'Améliorer l’activité du roi pour convertir un avantage ou défendre une finale.', en: 'Improve king activity to convert an advantage or defend an endgame.' }, detection: 'phase_context', availability: 'planned' },
  { id: 'winning-conversion', family: 'conversion', label: { fr: 'Conversion d’un avantage', en: 'Winning advantage conversion' }, description: { fr: 'Transformer un avantage évalué en gain réel sans laisser échapper la position.', en: 'Convert an evaluated advantage into a game win without letting the position slip.' }, detection: 'engine_and_board', availability: 'planned' },
  { id: 'draw-defense', family: 'defense', label: { fr: 'Défense d’une position inférieure', en: 'Defending an inferior position' }, description: { fr: 'Trouver les ressources qui maintiennent une position perdante ou égale défendable.', en: 'Find resources that keep an inferior or equal position defensible.' }, detection: 'engine_and_board', availability: 'planned' },
  { id: 'prophylaxis', family: 'defense', label: { fr: 'Prophylaxie', en: 'Prophylaxis' }, description: { fr: 'Prévenir le plan ou la menace adverse avant qu’elle ne devienne concrète.', en: 'Prevent the opponent’s plan or threat before it becomes concrete.' }, detection: 'sequence', availability: 'planned' },
  { id: 'outpost', family: 'position', label: { fr: 'Avant-poste', en: 'Outpost' }, description: { fr: 'Installer durablement une pièce sur une case difficile à contester, souvent soutenue par un pion.', en: 'Establish a piece on a durable, hard-to-challenge square, often pawn-supported.' }, detection: 'board_pattern', availability: 'partial' },
  { id: 'open-file', family: 'position', label: { fr: 'Colonne ouverte', en: 'Open file' }, description: { fr: 'Créer, contrôler ou exploiter une colonne ouverte avec les tours ou la dame.', en: 'Create, control, or exploit an open file with rooks or the queen.' }, detection: 'board_pattern', availability: 'partial' },
  { id: 'weak-square', family: 'position', label: { fr: 'Case faible', en: 'Weak square' }, description: { fr: 'Identifier et exploiter une case durablement difficile à défendre avec des pions.', en: 'Identify and exploit a square that is durably difficult to defend with pawns.' }, detection: 'board_pattern', availability: 'planned' },
]

export function getThemesByFamily(family: SkillFamily): SkillTheme[] {
  return skillThemes.filter((theme) => theme.family === family)
}

export function getSkillTheme(id: string): SkillTheme | undefined {
  return skillThemes.find((theme) => theme.id === id)
}
