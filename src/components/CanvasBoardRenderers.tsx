import { useEffect, useRef } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { defaultPieces } from './chessPieces'

type PieceCode = keyof typeof defaultPieces
type PieceArgs = { isDragging: boolean; squareWidth: number; square?: string }
type SquareProps = {
  children: React.ReactNode
  ref: React.Ref<any>
  squareColor: 'white' | 'black'
  style: Record<string, string | number>
}
type BoardColors = { light: string; dark: string }

// Keep the original SVG as an image instead of reinterpreting its paths.
// The browser's SVG renderer preserves every path, fill, stroke and transform.
const pieceImageSources = new Map<PieceCode, string>()
function getPieceImageSource(piece: PieceCode) {
  let source = pieceImageSources.get(piece)
  if (!source) {
    const markup = renderToStaticMarkup(defaultPieces[piece])
    source = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`
    pieceImageSources.set(piece, source)
  }
  return source
}

function ImagePiece({ piece, squareWidth }: PieceArgs & { piece: PieceCode }) {
  return (
    <img
      src={getPieceImageSource(piece)}
      alt=""
      aria-hidden="true"
      draggable={false}
      style={{
        display: 'block',
        width: squareWidth,
        height: squareWidth,
        objectFit: 'contain',
        pointerEvents: 'none',
        colorScheme: 'only light',
        forcedColorAdjust: 'none',
      }}
    />
  )
}

export const canvasPieces = Object.fromEntries(
  (Object.keys(defaultPieces) as PieceCode[]).map((piece) => [
    piece,
    (args: PieceArgs) => <ImagePiece {...args} piece={piece} />,
  ]),
) as Record<PieceCode, (args: PieceArgs) => React.ReactElement>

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

export function createCanvasSquare(colors: BoardColors): React.FC<SquareProps> {
  return function CanvasSquare({ children, squareColor, style, ref }) {
    const canvasRef = useRef<HTMLCanvasElement>(null)
    useEffect(() => {
      if (canvasRef.current) paintSquare(canvasRef.current, squareColor, style, colors)
    }, [squareColor, style.width, style.height, style.background, colors])

    return (
      <div ref={ref as React.Ref<HTMLDivElement>} style={{ ...style, position: 'relative', overflow: 'hidden', background: 'transparent' }}>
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
  }
}
