import { cloneElement, forwardRef, type ReactElement, useEffect, useRef, useState } from 'react'
import { defaultPieces } from './chessPieces'
import { drawVectorPiece, loadVectorPiece, preloadVectorPieces, type VectorPiece } from './pieceVectorRenderer'

preloadVectorPieces()

type PieceCode = keyof typeof defaultPieces
type PieceArgs = { isDragging: boolean; squareWidth: number; square?: string }
type SquareProps = {
  children: React.ReactNode
  squareColor: 'white' | 'black'
  style: Record<string, string | number>
}
type BoardColors = { light: string; dark: string; grain?: number }

// Render the original React SVG directly in the board DOM.
// No SVG data URL, raster image, font glyph, or canvas conversion.
function SvgPiece({ piece, squareWidth }: PieceArgs & { piece: PieceCode }) {
  const artwork = defaultPieces[piece] as ReactElement<React.SVGProps<SVGSVGElement>>
  return cloneElement(artwork, {
    width: squareWidth,
    height: squareWidth,
    style: {
      display: 'block',
      width: squareWidth,
      height: squareWidth,
      maxWidth: '100%',
      maxHeight: '100%',
      colorScheme: 'only light',
      forcedColorAdjust: 'none',
      pointerEvents: 'none',
    },
  })
}

/**
 * Pièce dessinée avec l'API canvas (pas une image SVG, que Samsung Internet recolore en mode « site sombre »).
 * Pendant le chargement on n'affiche rien ; si le fichier est introuvable, on retombe sur le SVG intégré.
 */
function VectorPiece({ piece, squareWidth, isDragging, square }: PieceArgs & { piece: PieceCode }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [artwork, setArtwork] = useState<VectorPiece | null | undefined>(undefined)
  useEffect(() => {
    let alive = true
    void loadVectorPiece(piece).then((loaded) => { if (alive) setArtwork(loaded) })
    return () => { alive = false }
  }, [piece])

  const ratio = Math.min(3, Math.max(1, window.devicePixelRatio || 1))
  const pixels = Math.max(1, Math.round(squareWidth * ratio))
  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (canvas && ctx && artwork) drawVectorPiece(ctx, artwork, pixels, piece[0] === 'b' ? 'b' : 'w')
  }, [artwork, pixels])

  if (artwork === null) return <SvgPiece piece={piece} squareWidth={squareWidth} isDragging={isDragging} square={square} />
  return (
    <canvas
      ref={canvasRef}
      width={pixels}
      height={pixels}
      aria-hidden="true"
      style={{ display: 'block', width: squareWidth, height: squareWidth, pointerEvents: 'none' }}
    />
  )
}

export const canvasPieces = Object.fromEntries(
  (Object.keys(defaultPieces) as PieceCode[]).map((piece) => [
    piece,
    (args: PieceArgs) => <VectorPiece {...args} piece={piece} />,
  ]),
) as Record<PieceCode, (args: PieceArgs) => React.ReactElement>

/** Petit générateur pseudo-aléatoire : le grain est identique à chaque dessin d'une même case. */
function seeded(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Dessine des veines de bois (traits ondulés, sombres et clairs) sur une case déjà remplie. */
function paintGrain(ctx: CanvasRenderingContext2D, width: number, height: number, dark: boolean, strength: number) {
  const random = seeded(dark ? 7919 : 104729)
  const lines = Math.round(14 + 10 * strength)
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 0, width, height)
  ctx.clip()
  ctx.lineCap = 'round'
  for (let i = 0; i < lines; i++) {
    const y = random() * height
    const wave = (random() - 0.5) * height * 0.18
    const shade = random() < 0.6
    const alpha = (0.035 + random() * 0.07) * strength
    ctx.strokeStyle = shade ? `rgba(70,35,5,${alpha})` : `rgba(255,236,190,${alpha * 1.1})`
    ctx.lineWidth = Math.max(0.6, height * (0.012 + random() * 0.035))
    ctx.beginPath()
    ctx.moveTo(-2, y)
    ctx.bezierCurveTo(width * 0.3, y + wave, width * 0.65, y - wave, width + 2, y + wave * 0.4)
    ctx.stroke()
  }
  const sheen = ctx.createLinearGradient(0, 0, width, height)
  sheen.addColorStop(0, `rgba(255,255,255,${0.06 * strength})`)
  sheen.addColorStop(1, `rgba(0,0,0,${0.07 * strength})`)
  ctx.fillStyle = sheen
  ctx.fillRect(0, 0, width, height)
  ctx.restore()
}

function paintSquare(
  canvas: HTMLCanvasElement,
  squareColor: 'white' | 'black',
  style: Record<string, string | number>,
  colors: BoardColors,
) {
  const ratio = Math.max(1, window.devicePixelRatio || 1)
  const width = Number(style.width) || canvas.clientWidth
  const height = Number(style.height) || canvas.clientHeight
  if (!width || !height) return
  canvas.width = Math.round(width * ratio)
  canvas.height = Math.round(height * ratio)
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.scale(ratio, ratio)
  ctx.fillStyle = squareColor === 'black' ? colors.dark : colors.light
  ctx.fillRect(0, 0, width, height)
  if (colors.grain) paintGrain(ctx, width, height, squareColor === 'black', colors.grain)

  const background = String(style.background ?? '')
  const rgba = background.match(/rgba?\([^)]+\)/)
  if (rgba && !background.includes('radial-gradient')) {
    ctx.fillStyle = rgba[0]
    ctx.fillRect(0, 0, width, height)
  }
  if (background.includes('radial-gradient')) {
    const center = background.match(/rgba?\([^)]+\)/)?.[0] ?? 'rgba(20,30,40,.34)'
    ctx.beginPath()
    if (background.includes('58%')) {
      ctx.arc(width / 2, height / 2, width * 0.34, 0, Math.PI * 2)
      ctx.strokeStyle = center
      ctx.lineWidth = Math.max(2, width * 0.12)
      ctx.stroke()
    } else {
      ctx.arc(width / 2, height / 2, width * 0.11, 0, Math.PI * 2)
      ctx.fillStyle = center
      ctx.fill()
    }
  }
}

// forwardRef est indispensable : react-chessboard attache sa zone de dépôt (glisser-déposer) à la ref de la case.
type CustomSquare = NonNullable<React.ComponentProps<typeof import('react-chessboard').Chessboard>['customSquare']>

export function createCanvasSquare(colors: BoardColors): CustomSquare {
  const Square = forwardRef<HTMLDivElement, SquareProps>(function CanvasSquare({ children, squareColor, style }, ref) {
    const canvasRef = useRef<HTMLCanvasElement>(null)
    useEffect(() => {
      if (canvasRef.current) paintSquare(canvasRef.current, squareColor, style, colors)
    }, [squareColor, style.width, style.height, style.background, colors])

    return (
      <div ref={ref} style={{ ...style, position: 'relative', overflow: 'hidden', background: 'transparent' }}>
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          style={{ position: 'absolute', inset: 0, display: 'block', width: '100%', height: '100%', pointerEvents: 'none' }}
        />
        <div style={{ position: 'relative', display: 'flex', justifyContent: 'center', width: '100%', height: '100%' }}>
          {children}
        </div>
      </div>
    )
  })
  // Le type de la bibliothèque décrit une simple fonction ; elle transmet bien la ref à l'élément.
  return Square as unknown as CustomSquare
}
