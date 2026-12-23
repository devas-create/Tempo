import { useEffect, useMemo, useState } from 'react'
import { Chess, type Square as CSquare } from 'chess.js'
import { Chessboard } from 'react-chessboard'
import { useSettings } from '../SettingsProvider'
import { boardThemes, type BoardTheme } from '../settings'
import { canvasPieces, createCanvasSquare } from './CanvasBoardRenderers'
import { defaultPieces } from './chessPieces'
import { isPromotionMove, type PromotionPiece } from '../chess/promotion'

type Sq = Parameters<NonNullable<React.ComponentProps<typeof Chessboard>['onSquareClick']>>[0]

export type ArrowColor = 'good' | 'bad' | 'warn'
export interface Arrow {
  from: string
  to: string
  color: ArrowColor
}
// react-chessboard dessine les flèches en attributs SVG : il faut des couleurs réelles, pas des variables CSS.
const HEX: Record<ArrowColor, string> = { good: '#4CC38A', bad: '#EF6B5B', warn: '#E6B04A' }

const PROMOTIONS: Array<{ piece: PromotionPiece; fr: string; en: string }> = [
  { piece: 'q', fr: 'Dame', en: 'Queen' },
  { piece: 'r', fr: 'Tour', en: 'Rook' },
  { piece: 'b', fr: 'Fou', en: 'Bishop' },
  { piece: 'n', fr: 'Cavalier', en: 'Knight' },
]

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
  const [pendingPromotion, setPendingPromotion] = useState<{ from: string; to: string; color: 'w' | 'b' } | null>(null)
  useEffect(() => {
    setSelected(null)
    setPendingPromotion(null)
  }, [fen])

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

  const attempt = (from: string, to: string) => {
    if (!onMove) return false
    if (isPromotionMove(fen, from, to)) {
      const pawn = new Chess(fen).get(from as CSquare)
      if (pawn) {
        setPendingPromotion({ from, to, color: pawn.color })
        setSelected(null)
      }
      return false
    }
    const ok = onMove(from, to, undefined)
    setSelected(null)
    return ok
  }

  const onSquareClick = (sq: Sq) => {
    if (!onMove || pendingPromotion) return
    if (selected && legalFrom.some((m) => m.replace('x', '') === sq)) {
      attempt(selected, sq)
      return
    }
    const p = new Chess(fen).get(sq as CSquare)
    const turn = fen.split(' ')[1]
    setSelected(p && p.color === turn ? sq : null)
  }

  const choosePromotion = (piece: PromotionPiece) => {
    if (!pendingPromotion || !onMove) return
    const accepted = onMove(pendingPromotion.from, pendingPromotion.to, piece)
    if (accepted) {
      setPendingPromotion(null)
      setSelected(null)
    }
  }

  const promotionLabels = s.lang === 'fr'
  return (
    <div className="tempo-board" style={{ position: 'relative', width: '100%', touchAction: 'manipulation', colorScheme: 'only light' }}>
      <Chessboard
        id="tempo-board"
        position={fen}
        boardOrientation={flip ? 'black' : 'white'}
        arePiecesDraggable={!!onMove && !pendingPromotion}
        areArrowsAllowed={false}
        animationDuration={150}
        onPieceDrop={(from, to) => attempt(from, to)}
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
      {pendingPromotion && (
        <div
          role="presentation"
          onClick={() => setPendingPromotion(null)}
          style={{
            position: 'absolute', inset: 0, zIndex: 5, display: 'flex', alignItems: 'center',
            justifyContent: 'center', padding: 12, borderRadius: compact ? 6 : 12,
            background: 'rgba(5, 10, 16, .72)',
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-label={promotionLabels ? 'Choisir une pièce pour la promotion' : 'Choose a promotion piece'}
            onClick={(event) => event.stopPropagation()}
            style={{
              width: 'min(100%, 340px)', padding: '18px 14px', borderRadius: 16,
              background: 'var(--surface)', border: '1px solid var(--line)',
              boxShadow: '0 16px 48px rgba(0,0,0,.38)', display: 'flex',
              flexDirection: 'column', alignItems: 'center', gap: 12,
            }}
          >
            <strong style={{ fontSize: 16, textAlign: 'center' }}>
              {promotionLabels ? 'Choisis ta pièce' : 'Choose your piece'}
            </strong>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 8, width: '100%' }}>
              {PROMOTIONS.map(({ piece, fr, en }) => {
                const code = `${pendingPromotion.color}${piece.toUpperCase()}`
                return (
                  <button
                    key={piece}
                    type="button"
                    aria-label={promotionLabels ? fr : en}
                    onClick={() => choosePromotion(piece)}
                    style={{
                      minWidth: 0, minHeight: 76, display: 'flex', flexDirection: 'column',
                      alignItems: 'center', justifyContent: 'center', gap: 2, padding: '7px 3px',
                      borderRadius: 11, border: '1px solid var(--line)', background: 'var(--raised)',
                      color: 'var(--ink)', cursor: 'pointer', font: '600 12px Inter, sans-serif',
                      touchAction: 'manipulation',
                    }}
                  >
                    <span style={{ display: 'flex', width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                      {defaultPieces[code]}
                    </span>
                    <span>{promotionLabels ? fr : en}</span>
                  </button>
                )
              })}
            </div>
            <button
              type="button"
              onClick={() => setPendingPromotion(null)}
              style={{
                border: 0, background: 'transparent', color: 'var(--muted)',
                padding: '6px 12px', minHeight: 40, cursor: 'pointer', font: '500 14px Inter, sans-serif',
              }}
            >
              {promotionLabels ? 'Annuler' : 'Cancel'}
            </button>
          </section>
        </div>
      )}
    </div>
  )
}
