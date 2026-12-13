export interface Concept {
  c: string
  n: string
  d: string
}

export const concepts: Concept[] = [
  {
    c: 'Tactique',
    n: 'Fourchette',
    d: 'Une seule pièce attaque deux cibles à la fois.',
  },
  {
    c: 'Tactique',
    n: 'Pièce sans défense',
    d: 'Une pièce que rien ne protège se prend gratuitement.',
  },
  {
    c: 'Tactique',
    n: 'Clouage',
    d: 'Une pièce ne peut pas bouger sans exposer une pièce plus précieuse.',
  },
  {
    c: 'Tactique',
    n: 'Menace ignorée',
    d: 'Demande-toi ce que ton adversaire menace après ton coup.',
  },
  {
    c: 'Position',
    n: 'Contrôle du centre',
    d: 'e4, d4, e5 et d5 donnent de l’espace à tes pièces.',
  },
  {
    c: 'Position',
    n: 'Sécurité du roi',
    d: 'Roque tôt et garde les pions devant ton roi.',
  },
  {
    c: 'Finales',
    n: 'Opposition',
    d: 'Le roi qui a l’opposition gagne du terrain.',
  },
]

export const conceptCategories = ['Tous', 'Tactique', 'Position', 'Finales'] as const
