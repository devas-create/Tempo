import { Chess } from 'chess.js'
import type { Lang } from '../i18n'
import {
  otherColor,
  materialBalancePawns,
  developmentCounts,
  kingIsCentered,
  isEndgame,
  passedPawns,
  hasBishopPair,
  findHole,
  mobilityGap,
  pawnStructureFlaws,
  knightOnRim,
  enemyQueenUndefended,
  passiveRook,
  bishopHomeBlocked,
  enemyRookOnSecondRank,
  stalemateRiskMoves,
  pawnMajorityWing,
  pawnIslandCount,
  kingFarFromCenter,
  blockedPassedPawn,
  badBishopSquare,
  promotionRace,
  semiOpenRookFile,
} from './moveDetectors'
import { PIECE_NAMES, aPiece } from './explanationText'
import type { PieceType } from './explanationText'

export function buildExplanationContext(
  lang: Lang,
  input: { level?: number; ply?: number; strict?: boolean },
  afterFen: string,
  myColor: 'w' | 'b',
  afterGame: Chess | null,
): string[] {
  const lvl = input.level
  const basics = lvl === undefined || lvl < 1400
  const basics2 = lvl === undefined || lvl < 1200
  const advanced = lvl === undefined || lvl >= 1200
  const midgame = (input.ply ?? 99) >= 16

  const contextCandidates: string[] = []
  const pushContext = (guard: boolean, text: string) => {
    if (guard && contextCandidates.length < 30) contextCandidates.push(text)
  }

  const [placement, , rights] = afterFen.split(' ')
  const canCastle = (myColor === 'w' ? /[KQ]/ : /[kq]/).test(rights ?? '')
  const pawnsOnly = !/[qrbn]/i.test(placement)

  const diff = materialBalancePawns(afterFen, myColor)
  // « L'échange » veut dire une tour contre un fou ou un cavalier, pas seulement deux points d'écart.
  const count = (letters: string) => [...placement].filter((piece) => letters.includes(piece)).length
  const sign = myColor === 'w' ? 1 : -1
  const rooks = sign * (count('R') - count('r'))
  const minors = sign * (count('BN') - count('bn'))

  if (rooks === 1 && minors === -1 && diff >= 0 && advanced) {
    pushContext(
      true,
      lang === 'fr'
        ? 'Tu as gagné l\'échange : la stratégie est simple — échange les pièces (pas les pions) et gagne avec ta tour contre sa pièce mineure.'
        : 'You are up the exchange: the plan is simple — trade pieces (not pawns) and win with your rook against their minor piece.',
    )
  } else if (rooks === -1 && minors === 1 && diff <= 0 && advanced) {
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

  const stalemateMoves = afterGame ? stalemateRiskMoves(afterGame, Math.abs(diff)) : null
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
      const race = pawnsOnly ? promotionRace(afterFen, myColor) : null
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
    if (basics && (!input.strict || canCastle) && (!input.strict || (input.ply ?? 99) >= 12) && kingIsCentered(afterFen, myColor)) {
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
            ? 'Tu as une majorité de pions à l’aile dame : avance-la méthodiquement pour créer un pion passé pendant que l\'adversaire regarde ailleurs.'
            : 'Tu as une majorité de pions à l’aile roi : avance-la méthodiquement pour créer un pion passé pendant que l\'adversaire regarde ailleurs.'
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
  return contextCandidates
}
