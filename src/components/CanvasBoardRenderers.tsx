import { useEffect, useRef } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { defaultPieces } from './chessPieces'

type PieceCode = keyof typeof defaultPieces
type PieceArgs = { isDragging: boolean; squareWidth: number; square?: string }
type SquareProps = {
  children: React.ReactNode
  ref: React.Ref<HTMLElement>
  squareColor: 'white' | 'black'
  style: Record<string, string | number>
}
type BoardColors = { light: string; dark: string }

const svgMarkup = new Map<PieceCode, string>()
function getPieceSvg(piece: PieceCode) {
  let markup = svgMarkup.get(piece)
  if (!markup) {
    markup = renderToStaticMarkup(defaultPieces[piece])
    svgMarkup.set(piece, markup)
  }
  return markup
}

function CanvasPiece({ piece, squareWidth }: PieceArgs & { piece: PieceCode }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ratio = Math.max(1, window.devicePixelRatio || 1)
    canvas.width = Math.round(squareWidth * ratio)
    canvas.height = Math.round(squareWidth * ratio)
    const context = canvas.getContext('2d')
    if (!context) return
    const image = new Image()
    image.onload = () => {
      context.clearRect(0, 0, canvas.width, canvas.height)
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
    }
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(getPieceSvg(piece))
    return () => { image.onload = null }
  }, [piece, squareWidth])

  return <canvas ref={canvasRef} width={squareWidth} height={squareWidth} aria-hidden="true" style={{ display: 'block', width: squareWidth, height: squareWidth, pointerEvents: 'none' }} />
}

export const canvasPieces = Object.fromEntries(
  (Object.keys(defaultPieces) as PieceCode[]).map((piece) => [
    piece,
    (args: PieceArgs) => <CanvasPiece {...args} piece={piece} />,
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

export function createCanvasSquare(colors: BoardColors) {
  return function CanvasSquare({ children, ref, squareColor, style }: SquareProps) {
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
  }
}
