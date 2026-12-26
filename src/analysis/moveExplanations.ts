import { Chess, type Square } from 'chess.js'
import type { Lang } from '../i18n'
import { winPercent } from './winPercent'
import { detectPinsAfterMove } from './tacticalPins'
import { detectSkewerAfterMove } from './tacticalPatterns'
import { detectDiscoveredAttackAfterMove } from './tacticalPatterns'
import {
  otherColor,
  parseMove,
  findMateInOne,
  playQuiet,
  vulnerableAfter,
  findForkTargets,
  pinnedAgainstMe,
  betweenOnLine,
  isPassedPawn,
  backRankWeak,
  opponentForkThreat,
  materialBalancePawns,
  developmentCounts,
  kingIsCentered,
  isEndgame,
  passedPawns,
  hasBishopPair,
  findOverloaded,
  findHole,
  openFileAfterCapture,
  shieldCracked,
  mobilityGap,
  pawnStructureFlaws,
  knightOnRim,
  enemyQueenUndefended,
  rookToSeventh,
  knightOnOutpost,
  winsExchange,
  passiveRook,
  bishopHomeBlocked,
  rookBattery,
  rookBehindPassedPawn,
  favorableTrade,
  findTrappedPiece,
  kingAttackersCount,
  enemyRookOnSecondRank,
  enemyMinorInHole,
  stalemateRiskMoves,
  pawnMajorityWing,
  pawnIslandCount,
  kingFarFromCenter,
  rookToOpenFile,
  minorOnStrongSquare,
  rooksConnected,
  bishopCount,
  blockedPassedPawn,
  badBishopSquare,
  kingSquareOf,
  kingNoAir,
  promotionRace,
  cheapUndefendedAttack,
  semiOpenRookFile,
  PIECE_VALUE,
  type VulnerablePiece,
  type ForkTarget,
} from './moveDetectors'
// Explications de coups sans LLM : chaque phrase repose sur un fait vérifiable
// par les règles des échecs (mat, fourchette, clouage, pièce sans défense,
// échec forcé, roque, promotion, pion passé, développement…). C'est un pilier
// du produit : mesuré, jamais inventé. Même principe que la vision produit.

export interface ExplanationInput {
  fen: string // position avant le coup joué
  san: string // coup joué
  bestSan?: string
  bestUci?: string
  beforeCp: number // point de vue des Blancs
  afterCp: number // point de vue des Blancs
  color: 'white' | 'black'
  bestMate?: number | null // mat forcé dispo avant le coup, en coups (POV du joueur)
  ply?: number // demi-coups joués depuis le début de la partie
  withMeasure?: boolean // ajouter la phrase « chances de gain » (défaut : oui)
  level?: number // Elo estimé du joueur : sert à ne jamais dire l'évident
}

export type MotifId =
  | 'mate'
  | 'mateThreat'
  | 'fork'
  | 'pin'
  | 'doubleCheck'
  | 'hanging'
  | 'forcedMove'
  | 'promotion'
  | 'castle'
  | 'backrank'
  | 'development'
  | 'passedPawn'
  | 'savedPiece'
  | 'goodMove'
  | 'skewer'
  | 'discoveredAttack'
  | 'overload'
  | 'openFile'
  | 'kingShield'
  | 'structure'
  | 'mobility'
  | 'seventhRank'
  | 'outpost'
  | 'exchange'
  | 'battery'
  | 'trappedPiece'
  | 'kingAttack'
  | 'strongSquare'
  | 'connectedRooks'
  | 'bishopPair'

export interface ExplanationFact {
  text: string
  motif?: MotifId
}

export interface Explanation {
  text: string
  facts: ExplanationFact[]
  motif?: MotifId
  motifLabel?: string
}

const PIECE_NAMES = {
  fr: { q: 'dame', r: 'tour', b: 'fou', n: 'cavalier', p: 'pion', k: 'roi' },
  en: { q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn', k: 'king' },
} as const

type PieceType = keyof typeof PIECE_NAMES.fr

const PIECE_ARTICLE = {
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

const TIPS: Partial<Record<MotifId, Record<Lang, string>>> = {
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

const targetLabel = (lang: Lang, target: ForkTarget) =>
  lang === 'fr'
    ? `${PIECE_ARTICLE.fr[target.type as PieceType]} ${PIECE_NAMES.fr[target.type as PieceType]} (${target.square})`
    : `the ${PIECE_NAMES.en[target.type as PieceType]} (${target.square})`

/** « ta tour » / « ton cavalier » / « your queen ». */
const myPiece = (lang: Lang, type: string) =>
  lang === 'fr'
    ? `${type === 'q' || type === 'r' ? 'ta' : 'ton'} ${PIECE_NAMES.fr[type as PieceType]}`
    : `your ${PIECE_NAMES.en[type as PieceType]}`

const aPiece = (lang: Lang, type: string) =>
  lang === 'fr' ? `${PIECE_ARTICLE.fr[type as PieceType]} ${PIECE_NAMES.fr[type as PieceType]}` : `the ${PIECE_NAMES.en[type as PieceType]}`

export function explainMoveDetailed(lang: Lang, input: ExplanationInput): Explanation {
  const my = (cp: number) => (input.color === 'white' ? cp : -cp)
  const before = winPercent(my(input.beforeCp))
  const after = winPercent(my(input.afterCp))
  const drop = Math.max(0, before - after)
  const played = parseMove(input.fen, input.san)
  const best = input.bestSan
    ? parseMove(input.fen, input.bestSan)
    : input.bestUci
      ? parseMove(input.fen, input.bestUci, true)
      : undefined
  const bestLabel = best?.san ?? input.bestSan ?? input.bestUci ?? ''
  const afterGame = played ? playQuiet(input.fen, played) : null
  const bestGame = best ? playQuiet(input.fen, best) : null
  const afterFen = afterGame?.fen() ?? input.fen
  const myColor: 'w' | 'b' = input.color === 'white' ? 'w' : 'b'
  const facts: ExplanationFact[] = []
  const seenMotifs = new Set<MotifId>()
  const setMotif = (id: MotifId) => {
    seenMotifs.add(id)
  }
  const addFact = (text: string, id?: MotifId) => {
    if (id) setMotif(id)
    facts.push({ text, motif: id })
  }

  // ── Coup suffisant : tous les points positifs repérables.
  if (drop < 10) {
    if (played?.san.includes('#')) {
      addFact(lang === 'fr' ? 'Mat ! Un coup forcé, parfaitement vu.' : 'Mate! A forcing move, perfectly spotted.', 'mate')
    }
    if (best && played && best.san === played.san) {
      addFact(lang === 'fr' ? 'Exactement le coup que préfère le moteur.' : 'Exactly the engine’s move.', 'goodMove')
    }
    if (played) {
      const playedFork = findForkTargets(input.fen, played)
      const playedUci = `${played.from}${played.to}${played.promotion ?? ''}`
      const playedPin = detectPinsAfterMove(input.fen, playedUci).find(
        (candidate) => candidate.pinner === played.to || betweenOnLine(candidate.pinner, candidate.pinned, played.from),
      )
      if (playedFork) {
        addFact(
          lang === 'fr'
            ? `Fourchette ! Ton coup attaque à la fois ${playedFork.map((target) => targetLabel(lang, target)).join(' et ')} : ce qui crée deux menaces simultanées.`
            : `Fork! Your move attacks both ${playedFork.map((target) => targetLabel(lang, target)).join(' and ')}: creating two simultaneous threats.`,
          'fork',
        )
      }
      const playedSkewer = !playedFork && detectSkewerAfterMove(input.fen, playedUci)
      if (!playedFork && playedSkewer && afterGame) {
        const front = afterGame.get(playedSkewer.front as Square)
        const back = afterGame.get(playedSkewer.back as Square)
        addFact(
          lang === 'fr'
            ? `Bien vu : ton coup crée une enfilade — ta pièce attaque ${front ? aPiece(lang, front.type) : 'une pièce'} en ${playedSkewer.front}, avec ${back ? aPiece(lang, back.type) : 'une pièce'} en ${playedSkewer.back} derrière : si la première s'écarte, la seconde tombe.`
            : `Well played: your move creates a skewer — your piece attacks ${front ? `the ${PIECE_NAMES.en[front.type as PieceType]}` : 'a piece'} on ${playedSkewer.front}, with ${back ? `the ${PIECE_NAMES.en[back.type as PieceType]}` : 'a piece'} on ${playedSkewer.back} behind: if the first one moves, the second falls.`,
          'skewer',
        )
      }
      const playedDiscovered = !playedFork && !playedSkewer && detectDiscoveredAttackAfterMove(input.fen, playedUci)
      if (!playedFork && !playedSkewer && playedDiscovered && afterGame && playedDiscovered.targets.length > 0) {
        const target = afterGame.get(playedDiscovered.targets[0] as Square)
        addFact(
          lang === 'fr'
            ? `Attaque à la découverte ! Ta pièce se dégage et en révèle une autre qui frappe ${target ? aPiece(lang, target.type) : 'une pièce'} adverse en ${playedDiscovered.targets[0]}.`
            : `Discovered attack! Your piece steps aside, revealing another one that hits the enemy ${target ? PIECE_NAMES.en[target.type as PieceType] : 'piece'} on ${playedDiscovered.targets[0]}.`,
          'discoveredAttack',
        )
      }
      if (!playedFork && !playedSkewer && !playedDiscovered && playedPin) {
        const pinnedPiece = afterGame?.get(playedPin.pinned as Square)
        addFact(
          lang === 'fr'
            ? `Bien vu : ce coup cloue ${pinnedPiece ? `${aPiece(lang, pinnedPiece.type)} en ${playedPin.pinned}` : 'une pièce adverse'} — elle ne peut plus bouger sans conséquence.`
            : `Well played: this move pins ${pinnedPiece ? `${aPiece(lang, pinnedPiece.type)} on ${playedPin.pinned}` : 'an enemy piece'} — it can no longer move without consequences.`,
          'pin',
        )
      }
      if (afterGame && afterGame.inCheck() && !played.san.includes('#')) {
        const enemyKing = kingSquareOf(afterGame, otherColor(myColor))
        if (enemyKing && afterGame.attackers(enemyKing, myColor).length >= 2) {
          addFact(
            lang === 'fr'
              ? 'Double échec ! Le roi adverse est attaqué par deux pièces à la fois : il doit bouger, aucun parade n’existe. C’est le coup le plus fort du jeu.'
              : 'Double check! The enemy king is attacked by two pieces at once: it must move, no block or capture exists. The strongest move in chess.',
            'doubleCheck',
          )
        }
      }
      if (afterGame && !played.san.includes('#') && kingNoAir(afterGame.fen(), otherColor(myColor))) {
        addFact(
          lang === 'fr'
            ? 'Le roi adverse manque de cases de fuite : elles sont occupées ou contrôlées. Cela peut créer des motifs d’attaque, mais ne signifie pas à lui seul qu’un mat existe.'
            : 'The enemy king has few escape squares: they are occupied or controlled. This can create attacking chances, but does not by itself mean mate is available.',
          'kingAttack',
        )
      }
      if (afterGame && !played.san.includes('#')) {
        const cheap = cheapUndefendedAttack(afterGame, myColor)
        if (cheap) {
          addFact(
            lang === 'fr'
              ? `Bien vu : ${myPiece(lang, afterGame.get(cheap.attackerSquare)?.type ?? 'p')} en ${cheap.attackerSquare} attaque ${aPiece(lang, cheap.targetType)} en ${cheap.targetSquare}, sans défense — si l’adversaire ne réagit pas, tu la gagnes.`
              : `Well spotted: your ${PIECE_NAMES.en[afterGame.get(cheap.attackerSquare)?.type as PieceType]} on ${cheap.attackerSquare} attacks the undefended ${PIECE_NAMES.en[cheap.targetType as PieceType]} on ${cheap.targetSquare} — if they do not react, you win it.`,
            'hanging',
          )
        }
      }
      if (rookToSeventh(played) && afterGame) {
        const enemyPawns = afterGame.board().flat().filter((cell) => cell && cell.color !== played!.color && cell.type === 'p' && cell.square[1] === played!.to[1]).length
        if (enemyPawns >= 1) {
          addFact(
            lang === 'fr'
              ? `Ta tour s'installe sur la 7e rangée : elle grignote les pions adverses et enferme leur roi sur sa dernière rangée.`
              : `Your rook settles on the seventh rank: it picks off enemy pawns and traps their king on its back rank.`,
            'seventhRank',
          )
        }
      }
      if (played.piece === 'n' && knightOnOutpost(afterFen, played.to as Square, played.color)) {
        addFact(
          lang === 'fr'
            ? `Cavalier en avant-poste sur ${played.to} : protégé par un pion, aucun pion adverse ne pourra le chasser. C'est une base d'attaque.`
            : `Knight outpost on ${played.to}: protected by a pawn, no enemy pawn can ever chase it away. A perfect attacking base.`,
          'outpost',
        )
      }
      if (played.piece === 'r' && afterGame && rookBattery(afterFen, played)) {
        addFact(
          lang === 'fr'
            ? `Batterie de tours sur la colonne ${played.to[0]} : la deuxième appuie la première, c'est une pression très difficile à défendre.`
            : `Rook battery on the ${played.to[0]}-file: the second rook backs up the first, very hard to defend.`,
          'battery',
        )
      }
      if (played.piece === 'r' && rookBehindPassedPawn(afterFen, played)) {
        addFact(
          lang === 'fr'
            ? `Ta tour se place derrière ton pion passé : c'est la règle d'or (Tarrasch) — derrière, elle le pousse et le protège à la fois.`
            : `Your rook goes behind your passed pawn: the golden rule (Tarrasch) — from behind, it pushes and protects it at once.`,
          'passedPawn',
        )
      }
      if (played.piece === 'r' && rookToOpenFile(afterFen, played)) {
        addFact(
          lang === 'fr'
            ? `Ta tour prend la colonne ${played.to[0]}, devenue ouverte : les colonnes ouvertes sont le territoire des tours, c'est là qu'elles sont les plus fortes.`
            : `Your rook takes the open ${played.to[0]}-file: open files are rook territory, that is where they are strongest.`,
          'openFile',
        )
      }
      const isOutpostKnight = played.piece === 'n' && knightOnOutpost(afterFen, played.to as Square, played.color)
      if (!isOutpostKnight && minorOnStrongSquare(afterFen, played)) {
        addFact(
          lang === 'fr'
            ? `Ta pièce s'installe en ${played.to} : aucun pion adverse ne pourra jamais la chasser — une base durable pour attaquer.`
            : `Your piece settles on ${played.to}: no enemy pawn can ever chase it away — a durable base to attack from.`,
          'strongSquare',
        )
      }
      if ((input.ply ?? 99) < 20 && rooksConnected(afterFen, played.color)) {
        addFact(
          lang === 'fr'
            ? `Tes tours sont connectées : c'est le signal que ton développement est terminé, toutes tes pièces participent au jeu.`
            : `Your rooks are connected: a sign your development is complete, every piece takes part in the game.`,
          'connectedRooks',
        )
      }
      if (played.promotion) {
        addFact(lang === 'fr' ? 'La promotion se concrétise : bon calcul.' : 'The promotion is coming: well calculated.', 'promotion')
      }
      if (played.captured) {
        addFact(lang === 'fr' ? `Tu prends ${aPiece(lang, played.captured)} adverse. Vérifie tout de même les possibilités de reprise et les conséquences de l’échange.` : `You capture ${aPiece(lang, played.captured)}. Still check for recaptures and the consequences of the exchange.`, 'goodMove')
        const beforeDiff = materialBalancePawns(input.fen, myColor)
        if (favorableTrade(played, beforeDiff)) {
          addFact(
            lang === 'fr'
              ? `Tu es déjà en avance au matériel : échange pièces contre pièces, chaque échange te rapproche de la victoire.`
              : `You are already ahead in material: trade piece for piece, every trade brings the win closer.`,
            'exchange',
          )
        }
        if (winsExchange(played)) {
          addFact(
            lang === 'fr'
              ? `Tu viens de gagner l'échange (une tour contre une pièce mineure) : c'est un avantage réel, mais il faut le concrétiser — évite les échanges de pions qui mènent au nul.`
              : `You just won the exchange (a rook for a minor piece): a real advantage, but convert it — avoid pawn trades that lead to a draw.`,
            'exchange',
          )
        }
        if (played.captured === 'b' && bishopCount(afterFen, myColor) >= 2 && bishopCount(input.fen, otherColor(myColor)) >= 2 && bishopCount(afterFen, otherColor(myColor)) <= 1) {
          addFact(
            lang === 'fr'
              ? `Tu captures le second fou adverse : il ne lui en reste qu'un, et ta paire de fous vaut de l'or en position ouverte.`
              : `You capture the enemy's second bishop: they are left with one, and your bishop pair is worth gold in open positions.`,
            'bishopPair',
          )
        }
        if (played.captured === 'q') {
          addFact(
            lang === 'fr'
              ? `La dame adverse sort du plateau : c'est la pièce la plus forte. Le jeu se calme, chaque petit détail compte maintenant deux fois.`
              : `The enemy queen leaves the board: the strongest piece is gone. The game calms down, every detail now matters twice as much.`,
            'goodMove',
          )
        }
        const openedFile = openFileAfterCapture(input.fen, played)
        if (openedFile && (input.level === undefined || input.level < 1600)) {
          addFact(
            lang === 'fr'
              ? `En prenant, tu ouvres la colonne ${openedFile} : regarde qui peut l'utiliser avec ses tours.`
              : `By capturing you open the ${openedFile}-file: see who can use it with the rooks.`,
            'openFile',
          )
        }
      }
      if (played.san.includes('+') && !playedFork) {
        addFact(lang === 'fr' ? 'Bon coup forcé : l’échec met l’adversaire sous contrainte.' : 'Good forcing move: the check constrains your opponent.', 'forcedMove')
      }
      if (played.san.startsWith('O-O') || played.san.startsWith('O-O-O')) {
        addFact(lang === 'fr' ? 'Le roi à l’abri : c’est le bon réflexe.' : 'King sheltered: the right reflex.', 'castle')
      }
      if (!playedFork && !played.captured && !played.san.includes('+') && !played.promotion) {
        let saved = false
        try {
          const beforeGame = new Chess(input.fen)
          const wasAttacked = beforeGame.attackers(played.from as Square, otherColor(played.color)).length > 0
          if (wasAttacked && afterGame) {
            const stillAttacked = afterGame.attackers(played.to as Square, otherColor(played.color)).length > 0
            if (!stillAttacked) {
              saved = true
              addFact(
                lang === 'fr'
                  ? `Bien vu : ${myPiece(lang, played.piece)} était attaquée, tu l’as mise en sécurité.`
                  : `Well spotted: ${myPiece(lang, played.piece)} was attacked and you moved it to safety.`,
                'savedPiece',
              )
            }
          }
        } catch {
          // la règle saute si la position est inhabituelle
        }
        if (!saved && played.piece === 'p' && isPassedPawn(input.fen, played.to, played.color)) {
          addFact(
            lang === 'fr'
              ? 'Tu pousses ton pion passé : il n’a aucun pion adverse sur sa route, il doit courir vers la dame.'
              : 'You push your passed pawn: no enemy pawn stands in its way, it must run for the queen.',
            'passedPawn',
          )
        }
        if ((input.ply ?? 99) < 20 && (played.piece === 'n' || played.piece === 'b')) {
          const homeSquares = played.color === 'w' ? ['b1', 'g1', 'c1', 'f1'] : ['b8', 'g8', 'c8', 'f8']
          if (homeSquares.includes(played.from)) {
            addFact(
              lang === 'fr'
                ? `Tu développes ${myPiece(lang, played.piece)} : dans l’ouverture, chaque coup doit activer une pièce.`
                : `You develop ${myPiece(lang, played.piece)}: in the opening, every move should activate a piece.`,
              'development',
            )
          }
        }
        if (!saved && played.piece === 'q' && (input.ply ?? 99) < 10 && Number(played.to[1]) >= 4) {
          addFact(
            lang === 'fr'
              ? 'Ta dame sort très tôt : l’adversaire peut la poursuivre et gagner des temps. Développe d’abord cavaliers et fous, roque — la dame après.'
              : 'Your queen comes out too early: your opponent can chase it and win tempi. Develop knights and bishops first, castle — the queen after.',
            'development',
          )
        }
      }
    }
    if (facts.length === 0) {
      addFact(lang === 'fr' ? 'Coup solide : ta position ne se dégrade pas.' : 'Solid move: your position does not get worse.', 'goodMove')
    }
  } else {
    // ── Erreur : on accumule tous les faits vérifiables, du plus grave au plus précis.

    // 1. Le coup joué permet à l'adversaire de mater en un coup.
    if (afterGame) {
      const opponentMate = findMateInOne(afterGame.fen())
      if (opponentMate) {
        addFact(
          lang === 'fr'
            ? `Danger : après ton coup, l’adversaire avait un mat en un coup (${opponentMate}).`
            : `Danger: after your move, your opponent had a mate in one (${opponentMate}).`,
          'mateThreat',
        )
      }
    }

    // 2. Mat immédiat raté.
    if (best?.san.includes('#')) {
      addFact(
        lang === 'fr'
          ? `Tu avais mat en un coup (${bestLabel}) : cherchais-tu les coups forcés d’abord ?`
          : `You had mate in one (${bestLabel}): did you check forcing moves first?`,
        'mate',
      )
    }

    // 3. Mat forcé en plusieurs coups raté.
    if (input.bestMate && input.bestMate >= 2 && best && !best.san.includes('#')) {
      addFact(
        lang === 'fr'
          ? `Le moteur trouvait un mat forcé en ${input.bestMate} coups (${bestLabel}).`
          : `The engine found a forced mate in ${input.bestMate} (${bestLabel}).`,
        'mate',
      )
    }

    // 4. Fourchette ratée.
    if (best) {
      const fork = findForkTargets(input.fen, best)
      if (fork) {
        addFact(
          lang === 'fr'
            ? `${bestLabel} était une fourchette : ta pièce attaquait à la fois ${fork.map((target) => targetLabel(lang, target)).join(' et ')}.`
            : `${bestLabel} was a fork: your piece attacked both ${fork.map((target) => targetLabel(lang, target)).join(' and ')}.`,
          'fork',
        )
      }
    }

    // 4b. Enfilade ratée.
    if (best) {
      const skewer = detectSkewerAfterMove(input.fen, `${best.from}${best.to}${best.promotion ?? ''}`)
      if (skewer && bestGame) {
        const front = bestGame.get(skewer.front as Square)
        const back = bestGame.get(skewer.back as Square)
        addFact(
          lang === 'fr'
            ? `${bestLabel} était une enfilade : ta pièce attaquait ${front ? aPiece(lang, front.type) : 'une pièce'} en ${skewer.front}, avec ${back ? aPiece(lang, back.type) : 'une pièce'} en ${skewer.back} derrière — si l'une s'écarte, l'autre tombe.`
            : `${bestLabel} was a skewer: your piece attacked ${front ? `the ${PIECE_NAMES.en[front.type as PieceType]}` : 'a piece'} on ${skewer.front}, with ${back ? `the ${PIECE_NAMES.en[back.type as PieceType]}` : 'a piece'} on ${skewer.back} behind — if one moves, the other falls.`,
          'skewer',
        )
      }
    }

    // 4c. Attaque à la découverte ratée.
    if (best) {
      const discovered = detectDiscoveredAttackAfterMove(input.fen, `${best.from}${best.to}${best.promotion ?? ''}`)
      if (discovered && bestGame && discovered.targets.length > 0) {
        const target = bestGame.get(discovered.targets[0] as Square)
        addFact(
          lang === 'fr'
            ? `${bestLabel} était une attaque à la découverte : ta pièce se dégageait et en révélait une autre qui frappait ${target ? aPiece(lang, target.type) : 'une pièce'} adverse en ${discovered.targets[0]}.`
            : `${bestLabel} was a discovered attack: your piece stepped aside, revealing another one hitting the enemy ${target ? PIECE_NAMES.en[target.type as PieceType] : 'piece'} on ${discovered.targets[0]}.`,
          'discoveredAttack',
        )
      }
    }

    // 5. Prise gagnante ignorée / 6. mauvaise cible de prise.
    if (best?.captured && !played?.captured) {
      addFact(
        lang === 'fr'
          ? `Le moteur préférait ${bestLabel}, qui prenait ${aPiece(lang, best.captured)}.`
          : `The engine preferred ${bestLabel}, which captured ${aPiece(lang, best.captured)}.`,
        'hanging',
      )
    } else if (best?.captured && played?.captured && PIECE_VALUE[best.captured] > PIECE_VALUE[played.captured]) {
      addFact(
        lang === 'fr'
          ? `Ta prise prenait ${aPiece(lang, played.captured)}, mais ${bestLabel} prenait ${aPiece(lang, best.captured)}.`
          : `Your capture took ${aPiece(lang, played.captured)}, but ${bestLabel} took ${aPiece(lang, best.captured)}.`,
        'hanging',
      )
    }

    // 5b. Échange égal en retard matériel : chaque échange simple rapproche l'adversaire de la victoire.
    if (played?.captured && PIECE_VALUE[played.captured] === PIECE_VALUE[played.piece] && materialBalancePawns(input.fen, myColor) < 0) {
      addFact(
        lang === 'fr'
          ? 'Chaque échange simple arrange l’adversaire : tu es déjà en retard au matériel, il fallait garder les pièces et chercher des complications.'
          : 'Every even trade helps your opponent: you are already behind in material, keep the pieces and look for complications.',
        'exchange',
      )
    }

    // 7. Promotion ratée.
    if (best?.promotion && !played?.promotion) {
      addFact(
        lang === 'fr'
          ? `${bestLabel} promouvait ton pion : une pièce de plus, c’est souvent la victoire.`
          : `${bestLabel} promoted your pawn: one more piece often means the win.`,
        'promotion',
      )
    }

    // 7b. Sous-promotion alors que la dame était possible.
    if (played?.promotion && best?.promotion && played.promotion !== 'q' && best.promotion === 'q') {
      addFact(
        lang === 'fr'
          ? `Sous-promotion : ${bestLabel} donnait une dame, presque toujours le bon choix (sauf mat ou pat forcé).`
          : `Underpromotion: ${bestLabel} gave a queen, almost always the right choice (except forced mate or stalemate).`,
        'promotion',
      )
    }

    // 8. Coup forcé (échec) disponible — sauf si la fourchette décrit déjà le meilleur coup.
    if (best?.san.includes('+') && !played?.san.includes('+') && !seenMotifs.has('fork')) {
      addFact(
        lang === 'fr'
          ? `${bestLabel} donnait échec : un coup forcé était à ta portée.`
          : `${bestLabel} gave check: a forcing move was available.`,
        'forcedMove',
      )
    }

    // 9. Roque raté.
    if (best?.san.startsWith('O-O') && !played?.san.startsWith('O-O')) {
      addFact(
        lang === 'fr'
          ? `${bestLabel} mettait ton roi à l’abri.`
          : `${bestLabel} would have sheltered your king.`,
        'castle',
      )
    }

    // 10. Pièces devenues vulnérables (ou échange perdant).
    if (played) {
      const vulnerable = vulnerableAfter(input.fen, played)
      if (vulnerable.length > 0) {
        const movedHanging = vulnerable.some((item) => item.square === (played.to as Square))
        if (played.captured && movedHanging) {
          const item = vulnerable.find((entry) => entry.square === (played.to as Square))!
          addFact(
            lang === 'fr'
              ? `Ton échange perd du matériel : après ${played.san}, ${myPiece(lang, item.type)} en ${item.square} sera reprise${item.attackerType ? ` par ${aPiece(lang, item.attackerType)}` : ''}.`
              : `Your trade loses material: after ${played.san}, ${myPiece(lang, item.type)} on ${item.square} will be recaptured${item.attackerType ? ` by ${aPiece(lang, item.attackerType)}` : ''}.`,
            'hanging',
          )
        } else {
          const describe = (item: VulnerablePiece) =>
            lang === 'fr'
              ? `${myPiece(lang, item.type)} en ${item.square}` +
                (item.attackerType ? ` (attaquée par ${aPiece(lang, item.attackerType)} en ${item.attackerSquare})` : '') +
                (item.overworked ? ' — attaquée plus de fois qu’elle n’est défendue' : '')
              : `${myPiece(lang, item.type)} on ${item.square}` +
                (item.attackerType ? ` (attacked by ${aPiece(lang, item.attackerType)} on ${item.attackerSquare})` : '') +
                (item.overworked ? ' — attacked more times than it is defended' : '')
          const queen = vulnerable.find((item) => item.type === 'q')
          if (queen) {
            addFact(
              lang === 'fr'
                ? `Ta dame est tombée : elle est ${queen.attackerType ? `attaquée par ${aPiece(lang, queen.attackerType)} en ${queen.attackerSquare}` : 'attaquée'} sans défense suffisante après ton coup.`
                : `Your queen is lost: it is ${queen.attackerType ? `attacked by ${aPiece(lang, queen.attackerType)} on ${queen.attackerSquare}` : 'attacked'} without enough defence after your move.`,
              'hanging',
            )
          } else {
            const list = vulnerable.slice(0, 2).map(describe).join(lang === 'fr' ? ' et ' : ' and ')
            addFact(
              lang === 'fr'
                ? `Après ton coup, ${list} ${vulnerable.slice(0, 2).length === 1 ? 'est' : 'sont'} en danger.`
                : `After your move, ${list} ${vulnerable.slice(0, 2).length === 1 ? 'is' : 'are'} in danger.`,
              'hanging',
            )
          }
        }
      }
    }

    // 10b. Pièce surchargée après le coup.
    if (afterGame) {
      const over = findOverloaded(afterGame.fen(), myColor)
      if (over) {
        const targets = over.targets.map((item) => `${aPiece(lang, item.type)} en ${item.square}`)
        addFact(
          lang === 'fr'
            ? `${myPiece(lang, over.type)[0].toUpperCase() + myPiece(lang, over.type).slice(1)} en ${over.square} défend à la fois ${targets.join(' et ')}, toutes deux attaquées : elle est surchargée, un des deux tombera.`
            : `${myPiece(lang, over.type)[0].toUpperCase() + myPiece(lang, over.type).slice(1)} on ${over.square} defends both ${targets.join(' and ')}, both attacked: it is overloaded, one of them will fall.`,
          'overload',
        )
      }
    }

    // 10c. Abri du roi fissuré par un coup de pion.
    if (played && shieldCracked(input.fen, played)) {
      addFact(
        lang === 'fr'
          ? 'Tu fissures l’abri de pions devant ton roi : ces pions étaient son bouclier, avance-les seulement si c’est nécessaire.'
          : 'You crack the pawn shelter in front of your king: those pawns were its shield, move them only when necessary.',
        'kingShield',
      )
    }

    // 10d. Pièce adverse prisonnière (aucune fuite sûre) : une cible à venir.
    if (afterGame) {
      const trapped = findTrappedPiece(afterGame.fen(), otherColor(myColor))
      if (trapped) {
        addFact(
          lang === 'fr'
            ? `${aPiece(lang, trapped.type)[0].toUpperCase() + aPiece(lang, trapped.type).slice(1)} adverse en ${trapped.square} est prisonnier : toutes ses cases de fuite restent contrôlées — attaque-le ou ignore-le, il ne peut plus bouger sans se perdre.`
            : `The enemy ${PIECE_NAMES.en[trapped.type as PieceType]} on ${trapped.square} is trapped: every escape square stays covered — attack it or ignore it, it can no longer move without being lost.`,
          'trappedPiece',
        )
      }
    }

    // 10e. Plusieurs pièces adverses visent les cases autour de notre roi.
    if (afterGame) {
      const attackers = kingAttackersCount(afterGame.fen(), myColor)
      if (attackers >= 3) {
        addFact(
          lang === 'fr'
            ? `${attackers} pièces adverses visent les cases autour de ton roi : l'attaque se prépare, renforce ta sécurité ou contre-attaque avant qu'il ne soit trop tard.`
            : `${attackers} enemy pieces aim at the squares around your king: the attack is building up, shore up your safety or counterattack before it is too late.`,
          'kingAttack',
        )
      }
    }

    // 10e-bis. Le roi n'a plus aucune case de fuite.
    if (afterGame && kingNoAir(afterGame.fen(), myColor)) {
      addFact(
        lang === 'fr'
          ? 'Ton roi n’a plus aucune case de fuite : toutes les cases autour de lui sont occupées ou contrôlées par l’adversaire. Un simple échec peut être fatal — donne-lui de l’air ou défends ces cases.'
          : 'Your king has no escape square left: every square around it is occupied or controlled by the enemy. A single check can be fatal — give it air or defend those squares.',
        'kingAttack',
      )
    }

    // 10f. Pièce mineure adverse installée dans une case que nos pions ne peuvent plus contester.
    if (afterGame) {
      const settler = enemyMinorInHole(afterGame.fen(), myColor)
      if (settler) {
        addFact(
          lang === 'fr'
            ? `${aPiece(lang, settler.type)[0].toUpperCase() + aPiece(lang, settler.type).slice(1)} adverse s'est installé en ${settler.square} : aucun de tes pions ne pourra le chasser — échange-le ou attaque-le avec une pièce.`
            : `The enemy ${PIECE_NAMES.en[settler.type as PieceType]} has settled on ${settler.square}: none of your pawns can ever chase it away — trade it off or attack it with a piece.`,
          'outpost',
        )
      }
    }

    // 11. Pièce clouée après le coup (elle ne peut plus bouger).
    if (afterGame) {
      const pins = pinnedAgainstMe(afterGame.fen(), myColor)
      const movedPinned = played ? pins.find((item) => item.square === (played.to as Square)) : undefined
      if (movedPinned) {
        addFact(
          lang === 'fr'
            ? `${myPiece(lang, movedPinned.type)[0].toUpperCase() + myPiece(lang, movedPinned.type).slice(1)} en ${movedPinned.square} est maintenant clouée par ${aPiece(lang, movedPinned.byType)} en ${movedPinned.bySquare} : elle ne peut plus bouger sans exposer ton roi.`
            : `${myPiece(lang, movedPinned.type)[0].toUpperCase() + myPiece(lang, movedPinned.type).slice(1)} on ${movedPinned.square} is now pinned by ${aPiece(lang, movedPinned.byType)} on ${movedPinned.bySquare}: it can no longer move without exposing your king.`,
          'pin',
        )
      }
    }

    // 12. Fourchette imminente de l'adversaire.
    if (afterGame) {
      const threat = opponentForkThreat(afterGame.fen())
      if (threat) {
        addFact(
          lang === 'fr'
            ? `Attention : l’adversaire prépare une fourchette — ${threat.san} attaquerait ${threat.targets.map((target) => targetLabel(lang, target)).join(' et ')}.`
            : `Careful: your opponent is preparing a fork — ${threat.san} would attack ${threat.targets.map((target) => targetLabel(lang, target)).join(' and ')}.`,
          'fork',
        )
      }
    }

    // 13. Roi bloqué sur sa dernière rangée.
    if (backRankWeak(afterFen, myColor)) {
      addFact(
        lang === 'fr'
          ? 'Ton roi manque d’air : bloqué sur sa dernière rangée, un échec vertical serait fatal.'
          : 'Your king is short of air: stuck on its back rank, a vertical check would be fatal.',
        'backrank',
      )
    }

    // 14. Repli : ce que le meilleur coup faisait, d'après la notation seule.
    if (facts.length === 0 && input.bestSan) {
      addFact(
        lang === 'fr'
          ? `Le moteur préférait ${bestLabel} dans cette position.`
          : `The engine preferred ${bestLabel} in this position.`,
      )
    }
  }

  // ── Contexte de position : 2 messages maximum, choisis selon la situation ET le niveau.
  const lvl = input.level
  const basics = lvl === undefined || lvl < 1400
  const basics2 = lvl === undefined || lvl < 1200
  const advanced = lvl === undefined || lvl >= 1200
  const midgame = (input.ply ?? 99) >= 16

  const contextCandidates: string[] = []
  const pushContext = (guard: boolean, text: string) => {
    if (guard && contextCandidates.length < 8) contextCandidates.push(text)
  }

  const diff = materialBalancePawns(afterFen, myColor)
  if (diff >= 2 && diff <= 3 && advanced) {
    pushContext(
      true,
      lang === 'fr'
        ? 'Tu as gagné l\'échange : la stratégie est simple — échange les pièces (pas les pions) et gagne avec ta tour contre sa pièce mineure.'
        : 'You are up the exchange: the plan is simple — trade pieces (not pawns) and win with your rook against their minor piece.',
    )
  } else if (diff <= -2 && diff >= -3 && advanced) {
    pushContext(
      true,
      lang === 'fr'
        ? 'Tu as cédé l\'échange : ta pièce mineure doit compenser par l\'activité — évite les échanges, complique la position et vise ses pions.'
        : 'You are down the exchange: your minor piece must compensate with activity — avoid trades, complicate the position and hit their pawns.',
    )
  } else if (diff !== 0) {
    const n = Math.abs(diff)
    const pluriel = n > 1 ? 's' : ''
    pushContext(
      basics,
      lang === 'fr'
        ? diff > 0
          ? `Au bilan tu mènes au matériel (l'équivalent de ${n} pion${pluriel} d'avance) : échangez pièces pour pièces.`
          : `Tu es en retard au matériel (l'équivalent de ${n} pion${pluriel}) : cherche des complications plutôt qu'un jeu tranquille.`
        : diff > 0
          ? `You are ahead in material (the equivalent of ${n} pawn${pluriel}): trade pieces whenever you can.`
          : `You are behind in material (the equivalent of ${n} pawn${pluriel}): look for complications rather than a quiet game.`,
    )
  }

  const stalemateMoves = stalemateRiskMoves(afterGame as Chess, Math.abs(diff))
  if (stalemateMoves !== null) {
    pushContext(
      true,
      lang === 'fr'
        ? `Tu gagnes largement, mais ton adversaire n'a plus que ${stalemateMoves} coup${stalemateMoves > 1 ? 's' : ''} ${stalemateMoves > 1 ? 'légaux' : 'légal'} : attention au pat — il ne doit jamais rester sans coup.`
        : `You are winning big, but your opponent has only ${stalemateMoves} legal move${stalemateMoves > 1 ? 's' : ''} left: beware of stalemate — never leave them moveless.`,
    )
  }
  if (midgame) {
    if (kingIsCentered(afterFen, myColor)) {
      pushContext(
        true,
        lang === 'fr'
          ? 'Ton roi dort encore au centre alors que les dames sont sur l\'échiquier : roque ou prépare-lui un abri, c\'est la cible numéro une de l\'adversaire.'
          : 'Your king is still in the centre with queens on the board: castle or build it a shelter, it is the opponent’s target number one.',
      )
    }
    const blockedPawn = blockedPassedPawn(afterFen, myColor)
    if (blockedPawn) {
      pushContext(
        true,
        lang === 'fr'
          ? `Ton pion passé en ${blockedPawn.pawn} est bloqué par ${aPiece(lang, blockedPawn.blocker)} adverse en ${blockedPawn.blockerSquare} : dégage le bloqueur (échange-le ou attaque-le), le pion ne progressera jamais seul.`
          : `Your passed pawn on ${blockedPawn.pawn} is blockaded by the enemy ${PIECE_NAMES.en[blockedPawn.blocker as PieceType]} on ${blockedPawn.blockerSquare}: remove the blocker (trade it or attack it), the pawn will never advance on its own.`,
      )
    }
    const inactiveRook = passiveRook(afterFen, myColor)
    if (inactiveRook && advanced) {
      pushContext(
        true,
        lang === 'fr'
          ? `Ta tour en ${inactiveRook} dort sur sa case de départ : donne-lui une colonne ouverte ou une rangée à investir.`
          : `Your rook on ${inactiveRook} is asleep on its starting square: give it an open file or a rank to invade.`,
      )
    }
    const semiFile = semiOpenRookFile(afterFen, myColor)
    if (semiFile && advanced) {
      pushContext(
        true,
        lang === 'fr'
          ? `Ta tour contrôle la colonne ${semiFile}, semi-ouverte : il n'y a que des pions adverses dessus — double-la avec l'autre tour ou envahis les rangées adverses.`
          : `Your rook controls the semi-open ${semiFile}-file: only enemy pawns are on it — double it with the other rook or invade their ranks.`,
      )
    }
    const blockedBishop = bishopHomeBlocked(afterFen, myColor)
    if (blockedBishop && advanced) {
      pushContext(
        true,
        lang === 'fr'
          ? `Ton fou en ${blockedBishop} est enfermé derrière ses pions : libère sa diagonale avant qu'il ne reste spectateur.`
          : `Your bishop on ${blockedBishop} is trapped behind its pawns: free its diagonal before it stays a spectator.`,
      )
    }
    const raider = enemyRookOnSecondRank(afterFen, myColor)
    if (raider) {
      pushContext(
        true,
        lang === 'fr'
          ? `La tour adverse est postée en ${raider}, sur ta 2e rangée : elle attaque tes pions restés à la maison — chasse-la ou protège-les.`
          : `The enemy rook sits on ${raider}, on your second rank: it attacks the pawns still at home — chase it away or defend them.`,
      )
    }
    const poorBishop = badBishopSquare(afterFen, myColor)
    if (poorBishop && advanced) {
      pushContext(
        true,
        lang === 'fr'
          ? `Ton fou en ${poorBishop} est gêné par tes propres pions (fou « mauvais ») : libère sa diagonale ou échange-le contre une pièce active.`
          : `Your bishop on ${poorBishop} is hemmed in by your own pawns (a "bad bishop"): free its diagonal or trade it for an active piece.`,
      )
    }
    const hole = findHole(afterFen, myColor)
    if (hole) {
      pushContext(
        lvl === undefined || lvl >= 900,
        lang === 'fr'
          ? `La case ${hole} est une trouée : aucun de tes pions ne peut la défendre, une pièce adverse peut s'y installer.`
          : `Square ${hole} is a hole: none of your pawns can ever defend it, an enemy piece can settle there.`,
      )
    }
    if (advanced) {
      const mobility = mobilityGap(afterFen)
      if (mobility && mobility.theirs >= 15 && mobility.mine * 5 <= mobility.theirs * 3) {
        pushContext(
          true,
          lang === 'fr'
            ? `Ta position est étouffée : tes pièces contrôlent bien moins de cases que les siennes (${mobility.mine} contre ${mobility.theirs}). Cherche à échanger une pièce pour respirer.`
            : `Your position is cramped: your pieces control far fewer squares than theirs (${mobility.mine} vs ${mobility.theirs}). Trade a piece to breathe.`,
        )
      }
      const queenTarget = enemyQueenUndefended(afterFen, myColor)
      if (queenTarget) {
        pushContext(
          lvl === undefined || lvl < 1600,
          lang === 'fr'
            ? `La dame adverse en ${queenTarget} n'est pas défendue : cherche le moyen de la frapper.`
            : `The enemy queen on ${queenTarget} is undefended: look for a way to hit it.`,
        )
      }
    }
    if (basics) {
      const pawns = passedPawns(afterFen)
      const theirPawns = myColor === 'w' ? pawns.black : pawns.white
      const myPawns = myColor === 'w' ? pawns.white : pawns.black
      const theirHomeRank = myColor === 'w' ? '2' : '7'
      const myHomeRank = myColor === 'w' ? '7' : '2'
      const theirAdvanced = theirPawns.find((square) => square[1] === theirHomeRank)
      const myAdvanced = myPawns.find((square) => square[1] === myHomeRank)
      if (theirAdvanced) {
        pushContext(
          true,
          lang === 'fr'
            ? `Le pion adverse en ${theirAdvanced} est à un pas de la dame : bloque-le ou prends-le, c'est l'urgence numéro une.`
            : `The enemy pawn on ${theirAdvanced} is one step from queening: block or capture it, that is priority number one.`,
        )
      } else if (theirPawns.length > 0) {
        pushContext(
          true,
          lang === 'fr'
            ? `L'adversaire a un pion passé (${theirPawns[0]}) : garde une pièce devant lui ou devant sa case de promotion.`
            : `Your opponent has a passed pawn (${theirPawns[0]}): keep a piece in front of it or of its promotion square.`,
        )
      }
      if (myAdvanced) {
        pushContext(
          true,
          lang === 'fr'
            ? `Ton pion passé en ${myAdvanced} est à un pas de la dame : pousse-le dès que c'est sûr.`
            : `Your passed pawn on ${myAdvanced} is one step from queening: push it as soon as it is safe.`,
        )
      } else if (myPawns.length > 0) {
        pushContext(
          true,
          lang === 'fr'
            ? `Tu as un pion passé (${myPawns[0]}) : c'est ton atout — pousse-le ou appuie-le avec une pièce.`
            : `You have a passed pawn (${myPawns[0]}): it is your asset — push it or support it with a piece.`,
        )
      }
      const race = promotionRace(afterFen, myColor)
      if (race) {
        pushContext(
          lvl === undefined || lvl >= 900,
          lang === 'fr'
            ? `Course de pions : ton pion en ${race.mine.square} dame en ${race.mine.steps} coup${race.mine.steps > 1 ? 's' : ''}, le sien en ${race.theirs.square} en ${race.theirs.steps} — compte les coups, chaque tempo compte.`
            : `Pawn race: your pawn on ${race.mine.square} queens in ${race.mine.steps} move${race.mine.steps > 1 ? 's' : ''}, theirs on ${race.theirs.square} in ${race.theirs.steps} — count the moves, every tempo counts.`,
        )
      }
    }
    if (basics) {
      const passedMine = myColor === 'w' ? passedPawns(afterFen).white : passedPawns(afterFen).black
      const files = passedMine.map((square) => square.charCodeAt(0) - 97)
      if (passedMine.length >= 2 && files.some((f) => files.includes(f + 1))) {
        pushContext(
          true,
          lang === 'fr'
            ? `Tes pions passés (${passedMine.join(', ')}) sont connectés : poussez-les ensemble, ils se défendent mutuellement.`
            : `Your passed pawns (${passedMine.join(', ')}) are connected: push them together, they defend each other.`,
        )
      }
    }
    if (basics2) {
      const flaw = pawnStructureFlaws(afterFen, myColor)
      if (flaw) {
        pushContext(
          true,
          lang === 'fr'
            ? flaw.kind === 'doubled'
              ? `Tes pions (${flaw.squares.join(' et ')}) sont doublés : ils ne peuvent plus se défendre entre eux.`
              : `Tes pions (${flaw.squares.join(' et ')}) sont isolés : aucun pion voisin ne peut les défendre.`
            : flaw.kind === 'doubled'
              ? `Your pawns (${flaw.squares.join(' and ')}) are doubled: they can no longer defend each other.`
              : `Your pawns (${flaw.squares.join(' and ')}) are isolated: no neighbour pawn can defend them.`,
        )
      }
      const islands = pawnIslandCount(afterFen, myColor)
      if (islands >= 3) {
        pushContext(
          true,
          lang === 'fr'
            ? `Tes pions forment ${islands} îlots séparés : chaque îlot est une faiblesse que l'adversaire peut attaquer, garde une structure plus simple.`
            : `Your pawns form ${islands} separate islands: each island is a weakness your opponent can attack, keep a simpler structure.`,
        )
      }
      const rim = knightOnRim(afterFen, myColor)
      if (rim) {
        pushContext(
          true,
          lang === 'fr'
            ? `Ton cavalier en ${rim} est au bord de l'échiquier : il ne contrôle presque rien, replace-le vers le centre.`
            : `Your knight on ${rim} is on the rim: it barely controls anything, bring it toward the centre.`,
        )
      }
    }
    if (advanced && pawnIslandCount(afterFen, otherColor(myColor)) >= 3) {
      pushContext(
        true,
        lang === 'fr'
          ? `L'adversaire a ${pawnIslandCount(afterFen, otherColor(myColor))} îlots de pions : attaque son îlot le plus avancé, c'est la cible la plus fragile.`
          : `Your opponent has ${pawnIslandCount(afterFen, otherColor(myColor))} pawn islands: attack their most advanced island, it is the most fragile target.`,
      )
    }
    if (advanced && hasBishopPair(afterFen, otherColor(myColor))) {
      pushContext(
        true,
        lang === 'fr'
          ? `L'adversaire a la paire de fous : évite d'ouvrir la position en grand, et organise l'échange d'un de ses fous pour neutraliser cet avantage.`
          : `Your opponent has the bishop pair: avoid opening the position wide, and organize the trade of one of their bishops to neutralize that advantage.`,
      )
    }
    if (contextCandidates.length < 4 && hasBishopPair(afterFen, myColor)) {
      pushContext(
        true,
        lang === 'fr'
          ? 'Tu as la paire de fous : évite d’échanger un des deux sans compensation, elle vaut en position ouverte.'
          : 'You have the bishop pair: avoid trading one without compensation, it shines in open positions.',
      )
    }
  } else if ((input.ply ?? 99) < 24) {
    if (basics && kingIsCentered(afterFen, myColor)) {
      pushContext(
        true,
        lang === 'fr'
          ? 'Ton roi est encore au centre : le roque est la priorité des priorités.'
          : 'Your king is still in the centre: castling is the top priority.',
      )
    }
    const dev = developmentCounts(afterFen)
    const devDiff = myColor === 'w' ? dev.white - dev.black : dev.black - dev.white
    if (devDiff >= 2) {
      pushContext(
        basics,
        lang === 'fr'
          ? `Tu as ${devDiff} pièces de développement d'avance : ouvre des lignes pendant que c'est ton tour de jouer.`
          : `You are ${devDiff} pieces ahead in development: open lines while it is your turn.`,
      )
    } else if (devDiff <= -2) {
      pushContext(
        basics,
        lang === 'fr'
          ? `Tu es en retard de ${Math.abs(devDiff)} pièces de développement : sors tes pièces avant d'attaquer.`
          : `You are ${Math.abs(devDiff)} pieces behind in development: bring your pieces out before attacking.`,
      )
    }
  }
  if ((input.ply ?? 99) >= 16) {
    const majority = pawnMajorityWing(afterFen, myColor)
    if (majority && advanced) {
      pushContext(
        true,
        lang === 'fr'
          ? majority === 'queenside'
            ? 'Tu as une majorité de pions à gauche : avance-la méthodiquement pour créer un pion passé pendant que l\'adversaire regarde ailleurs.'
            : 'Tu as une majorité de pions à droite : avance-la méthodiquement pour créer un pion passé pendant que l\'adversaire regarde ailleurs.'
          : majority === 'queenside'
            ? 'You have a queenside pawn majority: advance it methodically to create a passed pawn while the opponent looks elsewhere.'
            : 'You have a kingside pawn majority: advance it methodically to create a passed pawn while the opponent looks elsewhere.',
      )
    }
  }
  if ((input.ply ?? 99) >= 24 && isEndgame(afterFen)) {
    if (diff >= 3) {
      pushContext(
        true,
        lang === 'fr'
          ? 'Tu mènes en finale : le plan est simple — échange les pièces (pas les pions) et fais courir ton pion passé.'
          : 'You are ahead in the endgame: the plan is simple — trade pieces (not pawns) and run your passed pawn.',
      )
    }
    const farKing = kingFarFromCenter(afterFen, myColor)
    if (farKing) {
      pushContext(
        true,
        lang === 'fr'
          ? `Ton roi en ${farKing} reste loin du combat : en finale, c'est la pièce la plus forte — marche vers le centre, chaque coup du roi compte.`
          : `Your king on ${farKing} stays far from the action: in the endgame it is the strongest piece — walk it toward the centre, every king move counts.`,
      )
    }
    pushContext(
      true,
      lang === 'fr'
        ? 'La finale approche : active ton roi, il devient une pièce offensive à part entière.'
        : 'The endgame is near: activate your king, it becomes a full attacking piece.',
    )
  }
  const context = contextCandidates.slice(0, 4)

  const primaryMotif = facts.find((fact) => fact.motif && fact.motif !== 'goodMove')?.motif ?? facts.find((fact) => fact.motif)?.motif

  const finalFacts: ExplanationFact[] = [
    ...facts.slice(0, 6),
    ...context.map((text) => ({ text })),
  ]
  // Le conseil de méthode ne peut jamais être coupé par le contexte.
  if (primaryMotif && TIPS[primaryMotif]) {
    finalFacts.push({ text: TIPS[primaryMotif]![lang] })
  }

  // Quantification : toujours en dernier, uniquement sur les erreurs.
  if (drop >= 10 && input.withMeasure !== false) {
    finalFacts.push({
      text:
        lang === 'fr'
          ? `Tu passais de ${Math.round(before)} à ${Math.round(after)} % de chances de gain.`
          : `You went from ${Math.round(before)} to ${Math.round(after)}% winning chances.`,
    })
  }

  return {
    text: finalFacts.map((fact) => fact.text).join(' '),
    facts: finalFacts,
    motif: primaryMotif,
    motifLabel: primaryMotif ? MOTIF_LABELS[primaryMotif][lang] : undefined,
  }
}

export function explainMove(lang: Lang, input: ExplanationInput): string {
  return explainMoveDetailed(lang, input).text
}

/** Helpers internes exposés pour les tests. */
export const _internals = {
  backRankWeak,
  isPassedPawn,
  pinnedAgainstMe,
  vulnerableAfter,
  findForkTargets,
  findMateInOne,
  materialBalancePawns,
  developmentCounts,
  kingIsCentered,
  isEndgame,
  passedPawns,
  hasBishopPair,
  findOverloaded,
  findHole,
  openFileAfterCapture,
  shieldCracked,
  mobilityGap,
  pawnStructureFlaws,
  knightOnRim,
  enemyQueenUndefended,
  rookToSeventh,
  knightOnOutpost,
  winsExchange,
  passiveRook,
  bishopHomeBlocked,
  rookBattery,
  rookBehindPassedPawn,
  favorableTrade,
  findTrappedPiece,
  kingAttackersCount,
  enemyRookOnSecondRank,
  enemyMinorInHole,
  stalemateRiskMoves,
  pawnMajorityWing,
  pawnIslandCount,
  kingFarFromCenter,
  rookToOpenFile,
  minorOnStrongSquare,
  rooksConnected,
  bishopCount,
  blockedPassedPawn,
  badBishopSquare,
  kingSquareOf,
  kingNoAir,
  promotionRace,
  cheapUndefendedAttack,
  semiOpenRookFile,
}
