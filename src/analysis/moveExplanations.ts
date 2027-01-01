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
} from './moveDetectors'
// Explications de coups sans LLM : chaque phrase repose sur un fait vérifiable
// par les règles des échecs (mat, fourchette, clouage, pièce sans défense,
// échec forcé, roque, promotion, pion passé, développement…). C'est un pilier
// du produit : mesuré, jamais inventé. Même principe que la vision produit.

import { PIECE_NAMES, MOTIF_LABELS, TIPS, targetLabel, myPiece, aPiece, agree, localSan } from './explanationText'
import { findErrorCause } from './errorCause'
import type { PieceType } from './explanationText'
import { buildExplanationContext } from './explanationContext'
import { followLine } from './claimProof'
import { describeReply } from './replyDescription'
export { MOTIF_LABELS, motifConcept, PIECE_NAMES } from './explanationText'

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
  /**
   * Mode utilisé par l'application : une conséquence n'est affirmée que si la variante du moteur
   * la montre, et seules les remarques nouvelles à ce coup sont ajoutées (deux au plus).
   */
  strict?: boolean
  /** Variante du moteur à partir de la position avant le coup (commence par le meilleur coup). */
  bestPv?: string[]
  /** Variante du moteur après le coup joué (commence par la réponse adverse). */
  replyPv?: string[]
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
  const foe: 'w' | 'b' = myColor === 'w' ? 'b' : 'w'
  // Ce que les variantes du moteur montrent réellement : sans preuve, pas d'affirmation.
  const reply = followLine(afterFen, input.replyPv, myColor)
  const bestLine = followLine(input.fen, input.bestPv, myColor)
  const loose = !input.strict
  // Une reprise après ma prise n'est une perte que si je rends plus que ce que j'ai pris.
  const taken = played?.captured ? PIECE_VALUE[played.captured] : 0
  const replyLoses = loose || reply.gain + taken <= -1 || reply.mated === myColor
  const replyWins = loose || reply.gain >= 1 || reply.mated === foe
  const bestWins = loose || bestLine.gain >= 1 || bestLine.mated === foe
  const getsMated = loose || reply.mated === myColor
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
      if (playedFork && replyWins) {
        addFact(
          lang === 'fr'
            ? `Fourchette ! Ton coup attaque à la fois ${playedFork.map((target) => targetLabel(lang, target)).join(' et ')} : ce qui crée deux menaces simultanées.`
            : `Fork! Your move attacks both ${playedFork.map((target) => targetLabel(lang, target)).join(' and ')}: creating two simultaneous threats.`,
          'fork',
        )
      }
      const playedSkewer = !playedFork && detectSkewerAfterMove(input.fen, playedUci)
      if (!playedFork && playedSkewer && afterGame && replyWins) {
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
      if (!playedFork && !playedSkewer && playedDiscovered && afterGame && replyWins && playedDiscovered.targets.length > 0) {
        const target = afterGame.get(playedDiscovered.targets[0] as Square)
        addFact(
          lang === 'fr'
            ? `Attaque à la découverte ! Ta pièce se dégage et en révèle une autre qui frappe ${target ? aPiece(lang, target.type) : 'une pièce'} adverse en ${playedDiscovered.targets[0]}.`
            : `Discovered attack! Your piece steps aside, revealing another one that hits the enemy ${target ? PIECE_NAMES.en[target.type as PieceType] : 'piece'} on ${playedDiscovered.targets[0]}.`,
          'discoveredAttack',
        )
      }
      // Clouer un pion n'apprend presque rien et noyait les clouages qui comptent.
      if (!playedFork && !playedSkewer && !playedDiscovered && playedPin && afterGame?.get(playedPin.pinned as Square)?.type !== 'p') {
        const pinnedPiece = afterGame?.get(playedPin.pinned as Square)
        addFact(
          lang === 'fr'
            ? `Bien vu : ce coup cloue ${pinnedPiece ? `${aPiece(lang, pinnedPiece.type)} en ${playedPin.pinned}` : 'une pièce adverse'} — bouger cette pièce a un prix.`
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
      if (afterGame && !played.san.includes('#') && (loose || reply.mated === foe) && kingNoAir(afterGame.fen(), otherColor(myColor))) {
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
          // Sortir le roi d'un échec est obligatoire : rien à féliciter.
          if (wasAttacked && afterGame && played.piece !== 'k') {
            const stillAttacked = afterGame.attackers(played.to as Square, otherColor(played.color)).length > 0
            if (!stillAttacked) {
              saved = true
              addFact(
                lang === 'fr'
                  ? (played.piece === 'q' || played.piece === 'r'
                    ? `Bien vu : ${myPiece(lang, played.piece)} était attaquée, tu l’as mise en sécurité.`
                    : `Bien vu : ${myPiece(lang, played.piece)} était attaqué, tu l’as mis en sécurité.`)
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
      if (fork && bestWins) {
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
      if (skewer && bestGame && bestWins) {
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
      if (discovered && bestGame && bestWins && discovered.targets.length > 0) {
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
    // Une pièce défendue n'est pas « en prise » : sans gain montré par le moteur, c'est un échange.
    const onlyTrade = Boolean(input.strict && best?.captured && !bestWins
      && new Chess(input.fen).attackers(best.to as Square, foe).length > 0)
    if (best?.captured && onlyTrade) {
      if (!played?.captured || PIECE_VALUE[best.captured] > PIECE_VALUE[played.captured]) {
        addFact(
          lang === 'fr'
            ? `Le moteur préférait ${bestLabel}, qui prenait ${aPiece(lang, best.captured)} défendu${best.captured === 'q' || best.captured === 'r' ? 'e' : ''} : c’est un échange, pas une pièce gratuite.`
            : `The engine preferred ${bestLabel}, which captured a defended ${PIECE_NAMES.en[best.captured as PieceType]}: that is a trade, not a free piece.`,
        )
      }
    } else if (best?.captured && !played?.captured) {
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

    // Une grosse prise prouvée est la vraie raison : elle passe avant le motif qui l'accompagne.
    if (best?.captured && !played?.captured && !onlyTrade && bestWins && PIECE_VALUE[best.captured] >= 5) {
      const main = facts.findIndex((fact) => fact.motif === 'hanging')
      const first = facts.findIndex((fact) => fact.motif !== 'mate' && fact.motif !== 'mateThreat')
      if (main > first && first >= 0) facts.splice(first, 0, ...facts.splice(main, 1))
    }

    // 5b. Échange égal en retard matériel : chaque échange simple rapproche l'adversaire de la victoire.
    if (!input.strict && played?.captured && PIECE_VALUE[played.captured] === PIECE_VALUE[played.piece] && materialBalancePawns(input.fen, myColor) < 0) {
      addFact(
        lang === 'fr'
          ? 'Chaque échange simple arrange l’adversaire : tu es déjà en retard au matériel, il fallait garder les pièces et chercher des complications.'
          : 'Every even trade helps your opponent: you are already behind in material, keep the pieces and look for complications.',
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
    const cause = input.strict && played ? findErrorCause(lang, input.fen, played, reply, myColor) : null
    if (played) {
      // La pièce dont la cause parle déjà n'est pas signalée une seconde fois.
      const vulnerable = vulnerableAfter(input.fen, played).filter((item) => item.square !== cause?.square)
      if (vulnerable.length > 0 && replyLoses) {
        const movedHanging = vulnerable.some((item) => item.square === (played.to as Square))
        if (played.captured && movedHanging) {
          const item = vulnerable.find((entry) => entry.square === (played.to as Square))!
          addFact(
            lang === 'fr'
              ? `Ton échange perd du matériel : après ${played.san}, ${myPiece(lang, item.type)} en ${item.square} sera ${agree(item.type, 'repris', 'reprise')}${item.attackerType ? ` par ${aPiece(lang, item.attackerType)}` : ''}.`
              : `Your trade loses material: after ${played.san}, ${myPiece(lang, item.type)} on ${item.square} will be recaptured${item.attackerType ? ` by ${aPiece(lang, item.attackerType)}` : ''}.`,
            'hanging',
          )
        } else {
          const describe = (item: VulnerablePiece) =>
            lang === 'fr'
              ? `${myPiece(lang, item.type)} en ${item.square}` +
                (item.attackerType ? ` (${agree(item.type, 'attaqué', 'attaquée')} par ${aPiece(lang, item.attackerType)} en ${item.attackerSquare})` : '') +
                (item.overworked ? ` — ${agree(item.type, 'attaqué plus de fois qu’il n’est défendu', 'attaquée plus de fois qu’elle n’est défendue')}` : '')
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
      if (over && replyLoses) {
        const targets = over.targets.map((item) => `${aPiece(lang, item.type)} en ${item.square}`)
        addFact(
          lang === 'fr'
            ? `${myPiece(lang, over.type)[0].toUpperCase() + myPiece(lang, over.type).slice(1)} en ${over.square} défend à la fois ${targets.join(' et ')}, ${over.targets.every((item) => item.type === 'q' || item.type === 'r') ? 'toutes deux attaquées' : 'tous deux attaqués'} : ${agree(over.type, 'il est surchargé', 'elle est surchargée')}, un des deux tombera.`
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
      if (trapped && (loose || reply.moves.some((move) => move.color === myColor && move.captured && move.to === trapped.square))) {
        addFact(
          lang === 'fr'
            ? `${aPiece(lang, trapped.type)[0].toUpperCase() + aPiece(lang, trapped.type).slice(1)} adverse en ${trapped.square} est ${agree(trapped.type, 'prisonnier', 'prisonnière')} : toutes ses cases de fuite restent contrôlées — ${agree(trapped.type, 'attaque-le ou ignore-le, il', 'attaque-la ou ignore-la, elle')} ne peut plus bouger sans se perdre.`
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
    if (afterGame && getsMated && kingNoAir(afterGame.fen(), myColor)) {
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
            ? `${aPiece(lang, settler.type)[0].toUpperCase() + aPiece(lang, settler.type).slice(1)} adverse s'est ${agree(settler.type, 'installé', 'installée')} en ${settler.square} : aucun de tes pions ne pourra ${agree(settler.type, 'le', 'la')} chasser — ${agree(settler.type, 'échange-le ou attaque-le', 'échange-la ou attaque-la')} avec une pièce.`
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
            ? `${myPiece(lang, movedPinned.type)[0].toUpperCase() + myPiece(lang, movedPinned.type).slice(1)} en ${movedPinned.square} est maintenant ${agree(movedPinned.type, 'cloué', 'clouée')} par ${aPiece(lang, movedPinned.byType)} en ${movedPinned.bySquare} : ${agree(movedPinned.type, 'il', 'elle')} ne peut plus bouger sans exposer ton roi.`
            : `${myPiece(lang, movedPinned.type)[0].toUpperCase() + myPiece(lang, movedPinned.type).slice(1)} on ${movedPinned.square} is now pinned by ${aPiece(lang, movedPinned.byType)} on ${movedPinned.bySquare}: it can no longer move without exposing your king.`,
          'pin',
        )
      }
    }

    // 12. Fourchette imminente de l'adversaire.
    if (afterGame) {
      const threat = opponentForkThreat(afterGame.fen())
      // La menace n'est signalée que si le moteur la jouerait vraiment.
      if (threat && (loose || reply.moves.slice(0, 5).some((move) => move.color === foe && move.san === threat.san))) {
        addFact(
          lang === 'fr'
            ? `Attention : l’adversaire prépare une fourchette — ${threat.san} attaquerait ${threat.targets.map((target) => targetLabel(lang, target)).join(' et ')}.`
            : `Careful: your opponent is preparing a fork — ${threat.san} would attack ${threat.targets.map((target) => targetLabel(lang, target)).join(' and ')}.`,
          'fork',
        )
      }
    }

    // 13. Roi bloqué sur sa dernière rangée.
    if (getsMated && backRankWeak(afterFen, myColor)) {
      addFact(
        lang === 'fr'
          ? 'Ton roi manque d’air : bloqué sur sa dernière rangée, un échec vertical serait fatal.'
          : 'Your king is short of air: stuck on its back rank, a vertical check would be fatal.',
        'backrank',
      )
    }

    // 13a. La cause d'abord, quand la suite du moteur la prouve.
    if (cause) {
      const at = facts.filter((fact) => fact.motif === 'mateThreat' || fact.motif === 'mate').length
      facts.splice(at, 0, { text: cause.text, motif: 'hanging' })
      seenMotifs.add('hanging')
    }

    // 13b. Rien de concret trouvé : montrer ce que la suite du moteur fait réellement.
    const proven = !cause && facts.some((fact) => fact.motif === 'hanging' || fact.motif === 'mate' || fact.motif === 'mateThreat' || fact.motif === 'fork')
    if (input.strict && !proven && afterGame) {
      const why = describeReply(lang, afterFen, myColor, reply, taken)
      if (why) {
        if (facts.length === 0 && input.bestSan) {
          addFact(lang === 'fr' ? `Le moteur préférait ${bestLabel}.` : `The engine preferred ${bestLabel}.`)
        }
        addFact(why)
      }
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

  let context = buildExplanationContext(lang, input, afterFen, myColor, afterGame)
  if (input.strict) {
    // Seulement ce que ce coup change : une remarque déjà vraie avant lui a déjà été dite.
    const already = new Set(buildExplanationContext(lang, input, input.fen, myColor, null))
    context = context.filter((text) => !already.has(text)).slice(0, 2)
  } else {
    context = context.slice(0, 4)
  }

  const primaryMotif = facts.find((fact) => fact.motif && fact.motif !== 'goodMove')?.motif ?? facts.find((fact) => fact.motif)?.motif

  const finalFacts: ExplanationFact[] = [
    ...facts.slice(0, 6),
    ...context.map((text): ExplanationFact => ({ text })),
  ]
  // Le conseil de méthode ne peut jamais être coupé par le contexte.
  if (!input.strict && primaryMotif && TIPS[primaryMotif]) {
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

  for (const fact of finalFacts) fact.text = localSan(lang, fact.text)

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
