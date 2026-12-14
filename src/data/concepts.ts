import type { Lang } from '../i18n'
import type { ErrorCategory } from '../chess/parse'

export type ConceptCat = 'tactics' | 'position' | 'endgames'
type L = Record<Lang, string>

export interface Concept {
  slug: string
  cat: ConceptCat
  name: L
  desc: L
  // catégories d'erreurs qui signalent ce concept dans les parties du joueur
  related?: ErrorCategory[]
  page?: {
    fen: string
    flip: boolean
    highlight: string[]
    arrow: { from: string; to: string }
    caption: L
    spot: L[]
    escape: L[]
  }
}

export const concepts: Concept[] = [
  { slug: 'fork', cat: 'tactics', related: ['blunder', 'mistake'], name: { fr: 'Fourchette', en: 'Fork' }, desc: { fr: 'Une seule pièce attaque deux cibles à la fois.', en: 'One piece attacks two targets at once.' } },
  { slug: 'hanging', cat: 'tactics', related: ['blunder', 'mistake'], name: { fr: 'Pièce sans défense', en: 'Hanging piece' }, desc: { fr: 'Une pièce que rien ne protège se prend gratuitement.', en: 'A piece nothing protects can be taken for free.' } },
  {
    slug: 'pin',
    cat: 'tactics',
    related: ['blunder', 'mistake'],
    name: { fr: 'Clouage', en: 'Pin' },
    desc: { fr: 'Une pièce ne peut pas bouger sans exposer une pièce plus précieuse.', en: 'A piece cannot move without exposing a more valuable one.' },
    page: {
      fen: 'rn2kb1r/p3qppp/2p2n2/1N2p1B1/2B1P3/1Q6/PPP2PPP/R3K2R b KQkq - 0 10',
      flip: true,
      highlight: ['f6', 'e7', 'g5'],
      arrow: { from: 'g5', to: 'e7' },
      caption: {
        fr: 'Le fou g5 cloue le cavalier f6 contre la dame e7. Si le cavalier bouge, Fxe7.',
        en: 'The g5 bishop pins the f6 knight against the e7 queen. If the knight moves, Bxe7.',
      },
      spot: [
        { fr: 'Cherche une pièce adverse (fou, tour, dame) qui regarde une de tes pièces.', en: 'Look for an enemy piece (bishop, rook, queen) aiming at one of yours.' },
        { fr: 'Regarde ce qui se trouve juste derrière : roi, dame ou pièce non défendue.', en: 'Check what stands right behind it: king, queen or an undefended piece.' },
        { fr: 'Si la pièce clouée est attaquée une seconde fois, elle est souvent perdue.', en: 'If the pinned piece is attacked a second time, it is often lost.' },
      ],
      escape: [
        { fr: 'Déplace la pièce de derrière, ici la dame (Db4+ dans ta partie).', en: 'Move the piece behind it, here the queen (Qb4+ in your game).' },
        { fr: 'Ajoute un défenseur à la pièce clouée.', en: 'Add a defender to the pinned piece.' },
        { fr: 'Bloque la ligne avec un pion ou prends le clouant.', en: 'Block the line with a pawn or capture the pinning piece.' },
      ],
    },
  },
  { slug: 'threat', cat: 'tactics', related: ['blunder', 'mistake', 'inaccuracy'], name: { fr: 'Menace ignorée', en: 'Ignored threat' }, desc: { fr: 'Demande-toi ce que ton adversaire menace après ton coup.', en: 'Ask what your opponent threatens after your move.' } },
  { slug: 'center', cat: 'position', related: ['mistake', 'inaccuracy'], name: { fr: 'Contrôle du centre', en: 'Center control' }, desc: { fr: 'e4, d4, e5 et d5 donnent de l’espace à tes pièces.', en: 'e4, d4, e5 and d5 give your pieces room.' } },
  { slug: 'king', cat: 'position', related: ['blunder', 'mistake'], name: { fr: 'Sécurité du roi', en: 'King safety' }, desc: { fr: 'Roque tôt et garde les pions devant ton roi.', en: 'Castle early and keep pawns in front of your king.' } },
  { slug: 'opposition', cat: 'endgames', name: { fr: 'Opposition', en: 'Opposition' }, desc: { fr: 'Le roi qui a l’opposition gagne du terrain.', en: 'The king with the opposition gains ground.' } },
]

export const conceptCategories: ('all' | ConceptCat)[] = ['all', 'tactics', 'position', 'endgames']
export const findConcept = (slug?: string) => concepts.find((c) => c.slug === slug)
