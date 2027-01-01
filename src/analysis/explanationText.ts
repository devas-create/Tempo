import type { Lang } from '../i18n'
import type { ForkTarget } from './moveDetectorsShared'
import type { MotifId } from './moveExplanations'

export const PIECE_NAMES = {
  fr: { q: 'dame', r: 'tour', b: 'fou', n: 'cavalier', p: 'pion', k: 'roi' },
  en: { q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn', k: 'king' },
} as const

export type PieceType = keyof typeof PIECE_NAMES.fr

export const PIECE_ARTICLE = {
  fr: { q: 'la', r: 'la', b: 'le', n: 'le', p: 'le', k: 'le' },
  en: { q: 'the', r: 'the', b: 'the', n: 'the', p: 'the', k: 'the' },
} as const

export const MOTIF_LABELS: Record<MotifId, Record<Lang, string>> = {
  mate: { fr: 'Mat', en: 'Mate' },
  mateThreat: { fr: 'Mat adverse', en: 'Mate threat' },
  fork: { fr: 'Fourchette', en: 'Fork' },
  pin: { fr: 'Clouage', en: 'Pin' },
  doubleCheck: { fr: 'Double échec', en: 'Double check' },
  hanging: { fr: 'Pièce sans défense', en: 'Undefended piece' },
  forcedMove: { fr: 'Coup forcé', en: 'Forcing move' },
  promotion: { fr: 'Promotion', en: 'Promotion' },
  castle: { fr: 'Sécurité du roi', en: 'King safety' },
  backrank: { fr: 'Dernière rangée', en: 'Back rank' },
  development: { fr: 'Développement', en: 'Development' },
  passedPawn: { fr: 'Pion passé', en: 'Passed pawn' },
  savedPiece: { fr: 'Pièce sauvée', en: 'Saved piece' },
  goodMove: { fr: 'Bon coup', en: 'Good move' },
  skewer: { fr: 'Enfilade', en: 'Skewer' },
  discoveredAttack: { fr: 'Attaque à la découverte', en: 'Discovered attack' },
  overload: { fr: 'Pièce surchargée', en: 'Overloaded piece' },
  openFile: { fr: 'Colonne ouverte', en: 'Open file' },
  kingShield: { fr: 'Abri du roi', en: 'King shelter' },
  structure: { fr: 'Structure de pions', en: 'Pawn structure' },
  mobility: { fr: 'Mobilité', en: 'Mobility' },
  seventhRank: { fr: '7e rangée', en: 'Seventh rank' },
  outpost: { fr: 'Avant-poste', en: 'Outpost' },
  exchange: { fr: 'Échange gagnant', en: 'Won exchange' },
  battery: { fr: 'Batterie de tours', en: 'Rook battery' },
  trappedPiece: { fr: 'Pièce prisonnière', en: 'Trapped piece' },
  kingAttack: { fr: 'Attaque sur le roi', en: 'King attack' },
  strongSquare: { fr: 'Case forte', en: 'Strong square' },
  connectedRooks: { fr: 'Tours connectées', en: 'Connected rooks' },
  bishopPair: { fr: 'Paire de fous', en: 'Bishop pair' },
}

/** Concept pédagogique lié au motif (pour le lien « en savoir plus »). */
export const motifConcept = (motif: MotifId): string | undefined =>
  ({
    fork: 'fork',
    pin: 'pin',
    hanging: 'hanging',
    backrank: 'backrank',
    development: 'development',
    mate: 'king',
    mateThreat: 'king',
    castle: 'king',
    forcedMove: 'threat',
    savedPiece: 'hanging',
    promotion: undefined,
    passedPawn: undefined,
    doubleCheck: undefined,
    goodMove: undefined,
    skewer: undefined,
    discoveredAttack: 'threat',
    overload: 'hanging',
    openFile: undefined,
    kingShield: 'king',
    structure: undefined,
    mobility: undefined,
    seventhRank: undefined,
    outpost: undefined,
    exchange: undefined,
    battery: undefined,
    trappedPiece: 'hanging',
    kingAttack: 'king',
    strongSquare: undefined,
    connectedRooks: undefined,
    bishopPair: undefined,
  })[motif]

export const TIPS: Partial<Record<MotifId, Record<Lang, string>>> = {
  mate: {
    fr: 'Avant de jouer, regarde d’abord les coups forcés : échecs et prises sont ceux qui décident.',
    en: 'Before moving, look at forcing moves first: checks and captures decide the game.',
  },
  mateThreat: {
    fr: 'Avant chaque coup, demande-toi ce que l’adversaire menace vraiment, pas seulement ce qu’il attaque.',
    en: 'Before each move, ask what your opponent really threatens, not just what they attack.',
  },
  fork: {
    fr: 'Avant chaque coup adverse, cherche la case d’où une seule pièce attaquerait deux des tiennes.',
    en: 'After each enemy move, look for the square from which one piece would attack two of yours.',
  },
  pin: {
    fr: 'Une pièce clouée ne peut plus défendre ailleurs : compte-la comme absente de ta défense.',
    en: 'A pinned piece can no longer defend elsewhere: count it as absent from your defence.',
  },
  hanging: {
    fr: 'Avant de bouger, vérifie ce que ton coup attaque… et surtout ce qu’il expose.',
    en: 'Before moving, check what your move attacks… and above all what it exposes.',
  },
  backrank: {
    fr: 'Un coup de pion devant le roi donne de l’air : c’est souvent la sécurité du royaume.',
    en: 'A pawn move in front of your king gives air: it often buys safety for the whole kingdom.',
  },
  castle: {
    fr: 'Roque tôt : un roi resté au centre est une cible toute désignée.',
    en: 'Castle early: a king left in the centre is a standing target.',
  },
  promotion: {
    fr: 'Un pion passé doit courir : c’est une pièce de plus pour la fin de partie.',
    en: 'A passed pawn should run: it is an extra piece for the endgame.',
  },
  forcedMove: {
    fr: 'Échec, prise, menace : dans cet ordre, cherche toujours les coups forcés d’abord.',
    en: 'Check, capture, threat: in that order, always look for forcing moves first.',
  },
  development: {
    fr: 'Dans l’ouverture, chaque coup doit activer une pièce : sort cavaliers et fous avant les pions du côté roi.',
    en: 'In the opening, every move should activate a piece: bring out knights and bishops before king-side pawns.',
  },
}

export const targetLabel = (lang: Lang, target: ForkTarget) =>
  lang === 'fr'
    ? `${PIECE_ARTICLE.fr[target.type as PieceType]} ${PIECE_NAMES.fr[target.type as PieceType]} (${target.square})`
    : `the ${PIECE_NAMES.en[target.type as PieceType]} (${target.square})`

/** « ta tour » / « ton cavalier » / « your queen ». */
export const myPiece = (lang: Lang, type: string) =>
  lang === 'fr'
    ? `${type === 'q' || type === 'r' ? 'ta' : 'ton'} ${PIECE_NAMES.fr[type as PieceType]}`
    : `your ${PIECE_NAMES.en[type as PieceType]}`

export const aPiece = (lang: Lang, type: string) =>
  lang === 'fr' ? `${PIECE_ARTICLE.fr[type as PieceType]} ${PIECE_NAMES.fr[type as PieceType]}` : `the ${PIECE_NAMES.en[type as PieceType]}`

/** Accord en genre : la dame et la tour sont féminines. */
export const agree = (type: string, masculine: string, feminine: string) =>
  type === 'q' || type === 'r' ? feminine : masculine

const FRENCH_LETTER: Record<string, string> = { K: 'R', Q: 'D', R: 'T', B: 'F', N: 'C' }

/** Notation française (Cf3, Dxd5, e8=D) dans un coup ou une phrase ; en anglais, rien ne change. */
export const localSan = (lang: Lang, text: string) =>
  lang !== 'fr'
    ? text
    : text.replace(
      /(?<![\p{L}\d])([KQRBN])(?=[a-h]?[1-8]?x?[a-h][1-8](?![\p{L}\d]))|(?<==)[QRBN]/gu,
      (letter) => FRENCH_LETTER[letter],
    )
