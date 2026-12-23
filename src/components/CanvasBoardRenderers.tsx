import { cloneElement, forwardRef, type ReactElement, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { defaultPieces } from './chessPieces'
import { drawVectorPiece, loadVectorPiece, peekVectorPiece, preloadVectorPieces, type VectorPiece } from './pieceVectorRenderer'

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
  const [artwork, setArtwork] = useState<VectorPiece | null | undefined>(() => peekVectorPiece(piece))
  useEffect(() => {
    let alive = true
    void loadVectorPiece(piece).then((loaded) => { if (alive) setArtwork(loaded) })
    return () => { alive = false }
  }, [piece])

  const ratio = Math.min(3, Math.max(1, window.devicePixelRatio || 1))
  const pixels = Math.max(1, Math.round(squareWidth * ratio))
  // useLayoutEffect : la pièce est dessinée avant que l'écran soit rafraîchi (pas de case vide à l'arrivée).
  useLayoutEffect(() => {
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

/** Dessine un bois discret : bandes de teinte, fibres fines presque verticales et léger écart de teinte propre à chaque case. */
function paintGrain(ctx: CanvasRenderingContext2D, width: number, height: number, dark: boolean, strength: number, square: number) {
  const random = seeded(Math.floor(square * 1e9) + (dark ? 7919 : 104729))
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 0, width, height)
  ctx.clip()
  // Chaque case a sa propre teinte, comme des pièces de bois différentes.
  const tone = (random() - 0.5) * 0.12 * strength
  ctx.fillStyle = tone > 0 ? `rgba(255,240,205,${tone})` : `rgba(60,30,5,${-tone})`
  ctx.fillRect(0, 0, width, height)
  // Larges bandes verticales de teinte, très douces.
  for (let i = 0; i < 4; i++) {
    const x = random() * width
    const band = width * (0.15 + random() * 0.3)
    const bandGradient = ctx.createLinearGradient(x - band, 0, x + band, 0)
    const light = random() < 0.5
    const alpha = (0.03 + random() * 0.05) * strength
    const color = light ? '255,240,205' : '70,35,5'
    bandGradient.addColorStop(0, `rgba(${color},0)`)
    bandGradient.addColorStop(0.5, `rgba(${color},${alpha})`)
    bandGradient.addColorStop(1, `rgba(${color},0)`)
    ctx.fillStyle = bandGradient
    ctx.fillRect(x - band, 0, band * 2, height)
  }
  // Fibres fines : traits presque verticaux, légèrement ondulés.
  ctx.lineCap = 'round'
  const fibres = Math.round(26 + 22 * strength)
  for (let i = 0; i < fibres; i++) {
    const x = random() * width
    const drift = (random() - 0.5) * width * 0.1
    const wave = (random() - 0.5) * width * 0.05
    const shade = random() < 0.55
    const alpha = (0.03 + random() * 0.06) * strength
    ctx.strokeStyle = shade ? `rgba(80,42,10,${alpha})` : `rgba(255,243,215,${alpha * 1.2})`
    ctx.lineWidth = Math.max(0.5, width * (0.004 + random() * 0.012))
    const y0 = -2
    const y1 = height + 2
    ctx.beginPath()
    ctx.moveTo(x, y0)
    ctx.bezierCurveTo(x + wave, height * 0.33, x + drift - wave, height * 0.66, x + drift, y1)
    ctx.stroke()
  }
  ctx.restore()
}

function paintSquare(
  canvas: HTMLCanvasElement,
  squareColor: 'white' | 'black',
  style: Record<string, string | number>,
  colors: BoardColors,
  square: number,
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
  if (colors.grain) paintGrain(ctx, width, height, squareColor === 'black', colors.grain, square)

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
    const square = useRef(Math.random()).current
    useEffect(() => {
      if (canvasRef.current) paintSquare(canvasRef.current, squareColor, style, colors, square)
    }, [squareColor, style.width, style.height, style.background, colors])

    return (
      <div ref={ref} style={{ ...style, position: 'relative', background: 'transparent' }}>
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
