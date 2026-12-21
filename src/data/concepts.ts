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
    rule: L
  }
}

export const concepts: Concept[] = [
  {
    slug: 'fork',
    cat: 'tactics',
    related: ['blunder', 'mistake'],
    name: { fr: 'Fourchette', en: 'Fork' },
    desc: { fr: 'Une seule pièce attaque deux cibles à la fois.', en: 'One piece attacks two targets at once.' },
    page: {
      fen: 'r3k3/2N5/8/8/8/8/8/4K3 b - - 0 1',
      flip: true,
      highlight: ['c7', 'e8', 'a8'],
      arrow: { from: 'c7', to: 'e8' },
      caption: {
        fr: 'La fourchette est jouée : le cavalier c7 attaque le roi e8 et la tour a8 en même temps. Le roi doit fuir, et la tour tombera au coup suivant. Le cavalier est la pièce à fourchette la plus redoutable : il saute par-dessus tout le monde.',
        en: 'The fork is played: the c7 knight attacks the king e8 and the rook a8 at the same time. The king must run, and the rook will fall next move. The knight is the most dangerous forking piece: it jumps over everything.',
      },
      spot: [
        { fr: 'Ton roi et une pièce précieuse sont à distance de cavalier l’un de l’autre.', en: 'Your king and a valuable piece are a knight’s move apart.' },
        { fr: 'Tes reine et tour sont côte à côte, accessibles par un seul coup.', en: 'Your queen and rook sit side by side, reachable by a single move.' },
        { fr: 'Une pièce adverse se rapproche de ton camp sans craindre d’être prise.', en: 'An enemy piece approaches your camp without fear of being captured.' },
      ],
      escape: [
        { fr: 'Avant chaque coup adverse, regarde les cases d’où un cavalier attaquerait deux de tes pièces.', en: 'After each enemy move, check the squares from which a knight would attack two of your pieces.' },
        { fr: 'Évite de placer roi et pièce précieuse sur des cases proches de même couleur.', en: 'Avoid placing your king and a valuable piece on nearby squares of the same color.' },
        { fr: 'Si la fourchette est jouée : prends le cavalier, échange-le ou sauve une des deux cibles.', en: 'If the fork is played: capture the knight, trade it, or save one of the two targets.' },
      ],
      rule: {
        fr: 'Un cavalier qui s’approche de ton roi et d’une pièce chère annonce une fourchette : vérifie toujours ses cases d’arrivée.',
        en: 'A knight approaching your king or a valuable piece announces a fork: always check where it can land.',
      },
    },
  },
  {
    slug: 'hanging',
    cat: 'tactics',
    related: ['blunder', 'mistake'],
    name: { fr: 'Pièce sans défense', en: 'Hanging piece' },
    desc: { fr: 'Une pièce que rien ne protège se prend gratuitement.', en: 'A piece nothing protects can be taken for free.' },
    page: {
      fen: 'r1bqkbnr/1ppp1ppp/p1n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3',
      flip: false,
      highlight: ['b5', 'a6'],
      arrow: { from: 'a6', to: 'b5' },
      caption: {
        fr: 'Le fou b5 est attaqué par le pion a6 et aucune pièce blanche ne le défend. Il doit fuir, prendre ou être défendu — sinon le pion le prendra gratuitement. Les pions sont les attaquants qu’on oublie le plus.',
        en: 'The b5 bishop is attacked by the a6 pawn and no white piece defends it. It must run, capture or be defended — otherwise the pawn takes it for free. Pawns are the attackers people forget the most.',
      },
      spot: [
        { fr: 'Une pièce adverse vient de s’installer sur une case qui attaque l’une des tiennes.', en: 'An enemy piece has just landed on a square that attacks one of yours.' },
        { fr: 'Compte tes défenseurs sur la pièce attaquée : zéro ou un seul, c’est l’alerte.', en: 'Count your defenders on the attacked piece: zero or one means danger.' },
        { fr: 'Deux de tes pièces se défendent l’une l’autre de façon fragile : la chaîne casse au premier coup.', en: 'Two of your pieces protect each other loosely: the chain breaks at the first hit.' },
      ],
      escape: [
        { fr: 'Réponds à l’attaque : déplace la pièce, ajoute un défenseur ou capture l’attaquant.', en: 'Answer the attack: move the piece, add a defender, or capture the attacker.' },
        { fr: 'Avant chaque coup, balaye tes pièces une par une : laquelle est attaquée ?', en: 'Before every move, sweep through your pieces one by one: which one is attacked?' },
        { fr: 'Méfie-toi des pions adverses : ils coûtent peu et prennent cher.', en: 'Beware of enemy pawns: they cost little and take a lot.' },
      ],
      rule: {
        fr: 'Une pièce attaquée et sans défense doit réagir : bouger, se défendre ou s’échanger.',
        en: 'An attacked and undefended piece must react: move, defend, or trade it.',
      },
    },
  },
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
      rule: {
        fr: 'Une pièce clouée ne se défend plus toute seule : attaque-la une deuxième fois, et elle tombe.',
        en: 'A pinned piece no longer defends itself: attack it a second time, and it falls.',
      },
    },
  },
  {
    slug: 'threat',
    cat: 'tactics',
    related: ['blunder', 'mistake', 'inaccuracy'],
    name: { fr: 'Menace ignorée', en: 'Ignored threat' },
    desc: { fr: 'Demande-toi ce que ton adversaire menace après ton coup.', en: 'Ask what your opponent threatens after your move.' },
    page: {
      fen: 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq g3 0 2',
      flip: false,
      highlight: ['d8', 'h4', 'g4'],
      arrow: { from: 'd8', to: 'h4' },
      caption: {
        fr: 'Les Blancs ont joué f3 et g4 sans penser à leur roi : la diagonale vers e1 est ouverte et Dd8-h4 est mat. Une seule menace ignorée peut finir la partie.',
        en: 'White played f3 and g4 without thinking about their king: the diagonal to e1 is open and Qd8-h4 is checkmate. One ignored threat can end the game.',
      },
      spot: [
        { fr: 'Après chaque coup adverse, pose-toi la question : qu’est-ce que ce coup menace ?', en: 'After every enemy move, ask yourself: what does this move threaten?' },
        { fr: 'Regarde d’abord les coups de mat, puis les prises, puis les nouvelles attaques.', en: 'Look for mates first, then captures, then new attacks.' },
        { fr: 'Un coup adverse ouvre une ligne ou rapproche une pièce : quelle est sa cible ?', en: 'An enemy move opens a line or brings a piece closer: what is its target?' },
      ],
      escape: [
        { fr: 'La règle des trois questions : échec ? prise ? menace ?', en: 'The three-question rule: check? capture? threat?' },
        { fr: 'Si la menace est réelle, réponds-y avant de jouer ton propre plan.', en: 'If the threat is real, answer it before playing your own plan.' },
        { fr: 'Fais glisser la pièce adverse dans ta tête vers chaque case où elle peut aller.', en: 'Slide the enemy piece in your head to every square it can reach.' },
      ],
      rule: {
        fr: 'Chaque coup adverse crée une menace — ou non : trouve-la avant de jouer le tien.',
        en: 'Every enemy move creates a threat — or not: find it before playing yours.',
      },
    },
  },
  {
    slug: 'center',
    cat: 'position',
    related: ['mistake', 'inaccuracy'],
    name: { fr: 'Contrôle du centre', en: 'Center control' },
    desc: { fr: 'e4, d4, e5 et d5 donnent de l’espace à tes pièces.', en: 'e4, d4, e5 and d5 give your pieces room.' },
    page: {
      fen: 'rnbqkbnr/ppp2ppp/4p3/3p4/3PP3/8/PPP2PPP/RNBQKBNR w KQkq - 0 3',
      flip: false,
      highlight: ['d4', 'e4', 'd5', 'e6'],
      arrow: { from: 'e4', to: 'd5' },
      caption: {
        fr: 'Les pions d4 et e4 sont côte à côte : chacun défend l’autre et contrôle c5, d5, e5, f5. Les Noirs, avec la défense française, pressent d5 — deux armées qui se battent pour les mêmes quatre cases.',
        en: 'The d4 and e4 pawns stand side by side: each defends the other and controls c5, d5, e5, f5. Black, with the French Defence, pressures d5 — two armies fighting over the same four squares.',
      },
      spot: [
        { fr: 'Qui contrôle d4, d5, e4 et e5 sur la position ?', en: 'Who controls d4, d5, e4 and e5 in the position?' },
        { fr: 'Tes pièces sont-elles encore sur leurs cases de départ après 8-10 coups ?', en: 'Are your pieces still on their starting squares after 8-10 moves?' },
        { fr: 'Tes pions du centre sont-ils avancés et soutenus, ou reculés et isolés ?', en: 'Are your center pawns advanced and supported, or pushed back and isolated?' },
      ],
      escape: [
        { fr: 'Joue un pion au centre (e4, d4) ou presse-le avec une pièce.', en: 'Play a pawn to the center (e4, d4) or pressure it with a piece.' },
        { fr: 'Chaque coup de développement doit viser le centre ou le presser.', en: 'Every developing move should aim at, or pressure, the center.' },
        { fr: 'Si l’adversaire occupe trop le centre, provoque-le avec des coups de pions (c5, f6 ou f5).', en: 'If your opponent over-extends in the center, challenge it with pawn strikes (c5, f6 or f5).' },
      ],
      rule: {
        fr: 'Qui tient le centre voit tout le plateau : occupe-le, ou presse-le avec tes pièces.',
        en: 'Whoever holds the center sees the whole board: occupy it, or pressure it with your pieces.',
      },
    },
  },
  {
    slug: 'king',
    cat: 'position',
    related: ['blunder', 'mistake'],
    name: { fr: 'Sécurité du roi', en: 'King safety' },
    desc: { fr: 'Roque tôt et garde les pions devant ton roi.', en: 'Castle early and keep pawns in front of your king.' },
    page: {
      fen: 'r1b1k2r/pppp1ppp/2n5/8/8/2N2N2/PPPP1PPP/R1BQR1K1 b kq - 0 8',
      flip: true,
      highlight: ['e1', 'e8'],
      arrow: { from: 'e1', to: 'e8' },
      caption: {
        fr: 'Le roi noir est resté au centre et la colonne e est entièrement ouverte : la tour blanche donne échec. Le roque aurait mis le roi à l’abri depuis longtemps — et activé la tour.',
        en: 'The black king stayed in the center and the e-file is wide open: the white rook gives check. Castling would have sheltered the king long ago — and activated the rook.',
      },
      spot: [
        { fr: 'Après 8-10 coups, ton roi est-il encore au centre ?', en: 'After 8-10 moves, is your king still in the center?' },
        { fr: 'As-tu bougé les pions devant ton roi roqué sans raison précise ?', en: 'Have you moved the pawns in front of your castled king without a concrete reason?' },
        { fr: 'Une colonne ou une diagonale ouverte mène-t-elle vers ton roi ?', en: 'Does an open file or diagonal lead toward your king?' },
      ],
      escape: [
        { fr: 'Roque dans les 10 premiers coups en général : le roi gagne un bouclier et la tour entre en jeu.', en: 'Castle within the first 10 moves in general: the king gains a shield and the rook enters the game.' },
        { fr: 'Les trois pions du roque restent à la maison tant qu’il n’y a pas de raison concrète.', en: 'The three castling pawns stay home unless there is a concrete reason.' },
        { fr: 'Surveille les colonnes et diagonales ouvertes qui pointent vers ton roi.', en: 'Watch the open files and diagonals pointing at your king.' },
      ],
      rule: {
        fr: 'Un roi au centre est une cible : roque tôt et ne bouge pas les pions de l’abri sans raison.',
        en: 'A king in the center is a target: castle early and never move the shelter pawns without a reason.',
      },
    },
  },
  {
    slug: 'backrank',
    cat: 'tactics',
    related: ['blunder', 'mistake'],
    name: { fr: 'Mat de la dernière rangée', en: 'Back-rank mate' },
    desc: { fr: 'Un roi enfermé derrière ses pions ne peut pas fuir un mat sur la dernière rangée.', en: 'A king boxed in by its own pawns cannot escape a mate on the back rank.' },
    page: {
      fen: '6k1/5ppp/8/8/8/8/8/K2R4 w - - 0 1',
      flip: true,
      highlight: ['d8', 'g8', 'f7', 'g7', 'h7'],
      arrow: { from: 'd1', to: 'd8' },
      caption: {
        fr: 'Les pions f7, g7 et h7 ferment toutes les portes du roi : Td1-d8 est mat. Une seule case de sortie derrière le roi suffisait à parer cette menace.',
        en: 'The f7, g7 and h7 pawns close every exit for the king: Rd1-d8 is mate. One escape square behind the king would have parried this threat.',
      },
      spot: [
        { fr: 'Ton roi roqué est entouré de ses trois pions, sans case de sortie.', en: 'Your castled king is boxed in by its three pawns, with no escape square.' },
        { fr: 'Une tour ou une dame adverse regarde ta dernière rangée.', en: 'An enemy rook or queen looks at your back rank.' },
        { fr: 'Toutes tes pièces sont partie à l’attaque, aucune ne garde le fond.', en: 'All your pieces have joined the attack; none guards the back.' },
      ],
      escape: [
        { fr: 'Après le roque, creuse une case de sortie : une seule poussée h3 ou h6 suffit.', en: 'After castling, dig an escape square: a single h3 or h6 push is enough.' },
        { fr: 'Laisse une pièce (tour ou cavalier) surveiller la dernière rangée.', en: 'Keep one piece (rook or knight) watching the back rank.' },
        { fr: 'Compte les pièces qui attaquent ta rangée du fond et celles qui la défendent.', en: 'Count the pieces attacking your back rank and the ones defending it.' },
      ],
      rule: {
        fr: 'Un roi sans case de sortie derrière ses pions vit avec un mat en attente : creuse une fenêtre.',
        en: 'A king with no escape square behind its pawns lives with a mate waiting: dig a window.',
      },
    },
  },
  {
    slug: 'development',
    cat: 'position',
    related: ['mistake', 'inaccuracy'],
    name: { fr: 'Développement', en: 'Development' },
    desc: { fr: 'Sortir ses pièces vers le centre vaut mieux que des coups de pions sur les ailes.', en: 'Bring your pieces toward the center instead of pushing wing pawns.' },
    page: {
      fen: 'rnbqkbnr/1pp2pp1/p2p3p/4p3/2B1P3/5N2/PPPP1PPP/RNBQ1RK1 w kq - 0 5',
      flip: true,
      highlight: ['c6', 'a6', 'h6', 'd6'],
      arrow: { from: 'b8', to: 'c6' },
      caption: {
        fr: 'Les Noirs ont joué a6, h6 et d6 : trois coups de pions pendant que les Blancs sortaient leurs pièces et roquaient. Le coup naturel était Cb8-c6, vers le centre. Compte les pièces actives : 3 contre 0.',
        en: 'Black played a6, h6 and d6: three pawn moves while White developed pieces and castled. The natural move was Nb8-c6, toward the center. Count the active pieces: 3 to 0.',
      },
      spot: [
        { fr: 'Des coups de pions sur les ailes pendant que des pièces dorment à la maison.', en: 'Wing pawn moves while pieces sleep at home.' },
        { fr: 'La même pièce bouge deux fois sans raison précise.', en: 'The same piece moves twice without a concrete reason.' },
        { fr: 'Ton roi est encore au centre après 10 coups.', en: 'Your king is still in the center after 10 moves.' },
      ],
      escape: [
        { fr: 'Tant que rien d’urgent ne se passe, joue un coup de développement.', en: 'As long as nothing urgent is happening, play a developing move.' },
        { fr: 'Cavaliers et fous d’abord, une seule fois chacun, vers le centre.', en: 'Knights and bishops first, each one once, toward the center.' },
        { fr: 'Le roque est le meilleur coup de développement : il met le roi à l’abri et active la tour.', en: 'Castling is the best developing move: it shelters the king and activates the rook.' },
      ],
      rule: {
        fr: 'Chaque coup qui ne développe pas, ne répond pas à la menace adverse et ne prépare rien est un coup perdu.',
        en: 'Every move that develops nothing, answers no threat, and prepares nothing is a wasted move.',
      },
    },
  },
  {
    slug: 'opposition',
    cat: 'endgames',
    name: { fr: 'Opposition', en: 'Opposition' },
    desc: { fr: 'Le roi qui a l’opposition gagne du terrain.', en: 'The king with the opposition gains ground.' },
    page: {
      fen: '8/8/8/3k4/8/3K4/3P4/8 w - - 0 1',
      flip: false,
      highlight: ['d5', 'd3', 'd2'],
      arrow: { from: 'd3', to: 'd4' },
      caption: {
        fr: 'Les rois se font face, séparés d’une seule case : c’est l’opposition. Ici les Blancs doivent laisser le passage — le roi noir garde le contrôle de d4 et bloque le pion. Prendre la bonne opposition décide de toute la finale.',
        en: 'The kings face each other, one square apart: this is the opposition. Here White must give way — the black king keeps control of d4 and blocks the pawn. Winning the right opposition decides the whole endgame.',
      },
      spot: [
        { fr: 'Les deux rois se font face sur une même colonne ou rangée, une case entre eux.', en: 'The two kings face each other on the same file or rank, one square apart.' },
        { fr: 'Tu dois accompagner ton pion vers la promotion mais le roi adverse bloque le chemin.', en: 'You must shepherd your pawn to promotion, but the enemy king blocks the road.' },
        { fr: 'En finale, il ne reste qu’un pion : chaque tempo devient décisif.', en: 'In the endgame, only one pawn is left: every tempo becomes decisive.' },
      ],
      escape: [
        { fr: 'Garde un nombre impair de cases entre les rois pour prendre l’opposition à ton tour.', en: 'Keep an odd number of squares between the kings to take the opposition on your turn.' },
        { fr: 'Ne bouge pas ton roi quand il tient déjà l’opposition : avance le pion si possible.', en: 'Don’t move your king when it already holds the opposition: push the pawn if you can.' },
        { fr: 'Fais avancer ton roi DEVANT ton pion, jamais derrière.', en: 'March your king IN FRONT of your pawn, never behind it.' },
      ],
      rule: {
        fr: 'Quand les rois se font face, celui qui doit bouger cède du terrain : prends l’opposition sans avoir à bouger.',
        en: 'When the kings face each other, the one who must move gives ground: take the opposition so you don’t have to.',
      },
    },
  },
]

export const conceptCategories: ('all' | ConceptCat)[] = ['all', 'tactics', 'position', 'endgames']
export const findConcept = (slug?: string) => concepts.find((c) => c.slug === slug)
