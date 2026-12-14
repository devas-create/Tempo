import { useEffect, useMemo, useState } from 'react'
import { Chess, type Square as CSquare } from 'chess.js'
import { Chessboard } from 'react-chessboard'
import { useSettings } from '../SettingsProvider'
import { boardThemes } from '../settings'

type Sq = Parameters<NonNullable<React.ComponentProps<typeof Chessboard>['onSquareClick']>>[0]

export type ArrowColor = 'good' | 'bad' | 'warn'
export interface Arrow {
  from: string
  to: string
  color: ArrowColor
}
// react-chessboard dessine les flèches en attributs SVG : il faut des couleurs réelles, pas des variables CSS.
const HEX: Record<ArrowColor, string> = { good: '#4CC38A', bad: '#EF6B5B', warn: '#E6B04A' }

/**
 * Échiquier. Sans `onMove`, il est en lecture seule. Avec `onMove`, on peut déplacer les pièces
 * (glisser-déposer ou clic sur la pièce puis sur la case) ; `onMove` renvoie true si le coup est accepté.
 */
export function Board({
  fen,
  flip = false,
  highlight = [],
  arrows = [],
  onMove,
}: {
  fen: string
  flip?: boolean
  highlight?: string[]
  arrows?: Arrow[]
  onMove?: (from: string, to: string, promotion: string | undefined) => boolean
}) {
  const { s } = useSettings()
  const colors = boardThemes[s.board] ?? boardThemes.classic
  const [selected, setSelected] = useState<string | null>(null)
  useEffect(() => setSelected(null), [fen])

  const legalFrom = useMemo(() => {
    if (!selected) return []
    try {
      return new Chess(fen).moves({ square: selected as CSquare, verbose: true }).map((m) => m.to)
    } catch {
      return []
    }
  }, [fen, selected])

  const styles: Record<string, React.CSSProperties> = {}
  for (const h of highlight) styles[h] = { background: 'rgba(246,200,70,0.5)' }
  if (selected) styles[selected] = { background: 'rgba(79,195,200,0.45)' }
  for (const t of legalFrom) {
    styles[t] = { ...styles[t], background: (styles[t]?.background ?? '') + ' radial-gradient(circle, rgba(15,25,35,.35) 22%, transparent 24%)' }
  }

  const attempt = (from: string, to: string, piece?: string) => {
    if (!onMove) return false
    const promo = piece && /^[wb]P$/.test(piece) && (to[1] === '8' || to[1] === '1') ? 'q' : undefined
    const ok = onMove(from, to, promo)
    setSelected(null)
    return ok
  }

  const onSquareClick = (sq: Sq) => {
    if (!onMove) return
    if (selected && legalFrom.includes(sq)) {
      attempt(selected, sq, new Chess(fen).get(selected as CSquare) ? `${new Chess(fen).get(selected as CSquare)!.color}${new Chess(fen).get(selected as CSquare)!.type.toUpperCase()}` : undefined)
      return
    }
    const p = new Chess(fen).get(sq as CSquare)
    const turn = fen.split(' ')[1]
    setSelected(p && p.color === turn ? sq : null)
  }

  return (
    <div style={{ width: '100%', touchAction: 'manipulation' }}>
      <Chessboard
        id="tempo-board"
        position={fen}
        boardOrientation={flip ? 'black' : 'white'}
        arePiecesDraggable={!!onMove}
        areArrowsAllowed={false}
        animationDuration={150}
        onPieceDrop={(from, to, piece) => attempt(from, to, piece)}
        onSquareClick={onSquareClick}
        customArrows={arrows.map((a) => [a.from, a.to, HEX[a.color]] as [Sq, Sq, string])}
        customSquareStyles={styles}
        customDarkSquareStyle={{ backgroundColor: colors.dark }}
        customLightSquareStyle={{ backgroundColor: colors.light }}
        customBoardStyle={{ borderRadius: 10, overflow: 'hidden' }}
      />
    </div>
  )
}
