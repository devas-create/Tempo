import { analyzeKingActivity, classifyEndgame, detectDirectOpposition, type EndgameType } from './endgameAnalysis'
import { analyzeBishopEndgame, type BishopEndgameProfile } from './bishopEndgame'

export interface EndgamePositionEvidence {
  endgameType: EndgameType
  sideToMove: 'white' | 'black'
  material: {
    white: Record<'p' | 'n' | 'b' | 'r' | 'q', number>
    black: Record<'p' | 'n' | 'b' | 'r' | 'q', number>
  }
  kings: {
    white: { square: string; centerDistance: number; legalMoves: number | null }
    black: { square: string; centerDistance: number; legalMoves: number | null }
  }
  bishopProfile: BishopEndgameProfile | null
  directOpposition: null | {
    holder: 'white' | 'black'
    axis: 'file' | 'rank'
  }
}

/**
 * Returns inspectable board facts only. Center distance and legal move count are
 * descriptive features, not an evaluation of which king is better.
 */
export function describeEndgamePosition(fen: string): EndgamePositionEvidence | null {
  const classification = classifyEndgame(fen)
  const activity = analyzeKingActivity(fen)
  if (!classification || !activity || activity.length !== 2) return null
  const sideToMove = fen.split(' ')[1]
  if (sideToMove !== 'w' && sideToMove !== 'b') return null
  const white = activity.find((king) => king.color === 'white')
  const black = activity.find((king) => king.color === 'black')
  if (!white || !black) return null
  const opposition = detectDirectOpposition(fen)
  const bishopProfile = classification.type === 'bishop-endgame' ? analyzeBishopEndgame(fen) : null
  return {
    endgameType: classification.type,
    sideToMove: sideToMove === 'w' ? 'white' : 'black',
    material: { white: classification.white, black: classification.black },
    kings: {
      white: { square: white.square, centerDistance: white.centerDistance, legalMoves: white.legalMoves },
      black: { square: black.square, centerDistance: black.centerDistance, legalMoves: black.legalMoves },
    },
    bishopProfile,
    directOpposition: opposition ? { holder: opposition.holder, axis: opposition.axis } : null,
  }
}
