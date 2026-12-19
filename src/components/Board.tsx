import { useEffect, useMemo, useState } from 'react'
import { Chess, type Square as CSquare } from 'chess.js'
import { Chessboard } from 'react-chessboard'
import { useSettings } from '../SettingsProvider'
import { boardThemes, type BoardTheme } from '../settings'
import { canvasPieces, createCanvasSquare } from './CanvasBoardRenderers'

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
  theme,
  compact = false,
}: {
  fen: string
  flip?: boolean
  highlight?: string[]
  arrows?: Arrow[]
  onMove?: (from: string, to: string, promotion: string | undefined) => boolean
  theme?: BoardTheme // aperçu d'un thème précis (réglages)
  compact?: boolean // petit aperçu : sans coordonnées
}) {
  const { s } = useSettings()
  const colors = boardThemes[theme ?? s.board] ?? boardThemes.tempo
  const canvasSquare = useMemo(() => createCanvasSquare(colors), [colors])
  const [selected, setSelected] = useState<string | null>(null)
  useEffect(() => setSelected(null), [fen])

  const legalFrom = useMemo(() => {
    if (!selected) return []
    try {
      return new Chess(fen).moves({ square: selected as CSquare, verbose: true }).map((m) => m.to + (m.captured ? 'x' : ''))
    } catch {
      return []
    }
  }, [fen, selected])

  const styles: Record<string, React.CSSProperties> = {}
  for (const h of highlight) styles[h] = { background: 'rgba(246,200,70,0.5)' }
  if (selected) styles[selected] = { background: 'rgba(79,195,200,0.45)' }
  for (const m of legalFrom) {
    const t = m.replace('x', '')
    const dot = m.endsWith('x')
      ? 'radial-gradient(circle, transparent 58%, rgba(20,30,40,.38) 60%, rgba(20,30,40,.38) 74%, transparent 76%)'
      : 'radial-gradient(circle, rgba(20,30,40,.34) 21%, transparent 23%)'
    styles[t] = { ...styles[t], background: dot + (styles[t]?.background ? ', ' + styles[t].background : '') }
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
    if (selected && legalFrom.some((m) => m.replace('x', '') === sq)) {
      attempt(selected, sq, new Chess(fen).get(selected as CSquare) ? `${new Chess(fen).get(selected as CSquare)!.color}${new Chess(fen).get(selected as CSquare)!.type.toUpperCase()}` : undefined)
      return
    }
    const p = new Chess(fen).get(sq as CSquare)
    const turn = fen.split(' ')[1]
    setSelected(p && p.color === turn ? sq : null)
  }

  return (
    <div className="tempo-board" style={{ width: '100%', touchAction: 'manipulation', colorScheme: 'only light' }}>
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
        customDarkSquareStyle={{ backgroundColor: 'transparent' }}
        customLightSquareStyle={{ backgroundColor: 'transparent' }}
        customSquare={canvasSquare}
        customPieces={canvasPieces}
        showBoardNotation={!compact}
        customNotationStyle={{ fontSize: '11px', fontWeight: 700, opacity: 0.85 }}
        customBoardStyle={{ borderRadius: compact ? 6 : 12, overflow: 'hidden', boxShadow: compact ? 'none' : '0 4px 18px rgba(0,0,0,.28), 0 0 0 1px rgba(0,0,0,.12)' }}
      />
    </div>
  )
}
