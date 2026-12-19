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

const svgMarkup = new Map<PieceCode, string>()
function getPieceSvg(piece: PieceCode) {
  let markup = svgMarkup.get(piece)
  if (!markup) {
    markup = renderToStaticMarkup(defaultPieces[piece])
    svgMarkup.set(piece, markup)
  }
  return markup
}

type SvgPaint = {
  fill: string
  stroke: string
  strokeWidth: number
  strokeLinecap: CanvasLineCap
  strokeLinejoin: CanvasLineJoin
  fillRule: CanvasFillRule
  opacity: number
  fillOpacity: number
  strokeOpacity: number
}

const defaultPaint: SvgPaint = {
  fill: '#000000',
  stroke: 'none',
  strokeWidth: 1,
  strokeLinecap: 'butt',
  strokeLinejoin: 'miter',
  fillRule: 'nonzero',
  opacity: 1,
  fillOpacity: 1,
  strokeOpacity: 1,
}

function readSvgPaint(element: Element, parent: SvgPaint): SvgPaint {
  const paint = { ...parent }
  const declarations = (element.getAttribute('style') ?? '').split(';')
  for (const declaration of declarations) {
    const separator = declaration.indexOf(':')
    if (separator < 0) continue
    const key = declaration.slice(0, separator).trim()
    const value = declaration.slice(separator + 1).trim()
    if (key === 'fill') paint.fill = value
    else if (key === 'stroke') paint.stroke = value
    else if (key === 'stroke-width') paint.strokeWidth = Number.parseFloat(value) || 1
    else if (key === 'stroke-linecap') paint.strokeLinecap = value as CanvasLineCap
    else if (key === 'stroke-linejoin') paint.strokeLinejoin = value as CanvasLineJoin
    else if (key === 'fill-rule') paint.fillRule = value as CanvasFillRule
    else if (key === 'opacity') paint.opacity = Number.parseFloat(value)
    else if (key === 'fill-opacity') paint.fillOpacity = Number.parseFloat(value)
    else if (key === 'stroke-opacity') paint.strokeOpacity = Number.parseFloat(value)
  }

  const attributes: Array<[string, keyof SvgPaint]> = [
    ['fill', 'fill'],
    ['stroke', 'stroke'],
    ['stroke-width', 'strokeWidth'],
    ['stroke-linecap', 'strokeLinecap'],
    ['stroke-linejoin', 'strokeLinejoin'],
    ['fill-rule', 'fillRule'],
    ['opacity', 'opacity'],
    ['fill-opacity', 'fillOpacity'],
    ['stroke-opacity', 'strokeOpacity'],
  ]
  for (const [attribute, property] of attributes) {
    const value = element.getAttribute(attribute)
    if (value === null) continue
    if (property === 'strokeWidth' || property === 'opacity' || property === 'fillOpacity' || property === 'strokeOpacity') {
      ;(paint as unknown as Record<string, unknown>)[property] = Number.parseFloat(value)
    } else {
      ;(paint as unknown as Record<string, unknown>)[property] = value
    }
  }
  return paint
}

function applySvgTransform(context: CanvasRenderingContext2D, element: Element) {
  const transform = element.getAttribute('transform')
  if (!transform) return
  const matrix = transform.match(/matrix\s*\(([^)]+)\)/)
  if (matrix) {
    const values = matrix[1].split(/[\s,]+/).map(Number)
    if (values.length === 6 && values.every(Number.isFinite)) {
      context.transform(values[0], values[1], values[2], values[3], values[4], values[5])
    }
  }
}

function paintSvgElement(
  context: CanvasRenderingContext2D,
  element: Element,
  parentPaint: SvgPaint,
) {
  context.save()
  applySvgTransform(context, element)
  const paint = readSvgPaint(element, parentPaint)
  const tag = element.tagName.toLowerCase()

  if (tag === 'path') {
    const data = element.getAttribute('d')
    if (data) {
      const path = new Path2D(data)
      if (paint.fill !== 'none') {
        context.globalAlpha = paint.opacity * paint.fillOpacity
        context.fillStyle = paint.fill
        context.fill(path, paint.fillRule)
      }
      if (paint.stroke !== 'none') {
        context.globalAlpha = paint.opacity * paint.strokeOpacity
        context.strokeStyle = paint.stroke
        context.lineWidth = paint.strokeWidth
        context.lineCap = paint.strokeLinecap
        context.lineJoin = paint.strokeLinejoin
        context.stroke(path)
      }
    }
  } else if (tag === 'circle') {
    const x = Number(element.getAttribute('cx') ?? 0)
    const y = Number(element.getAttribute('cy') ?? 0)
    const radius = Number(element.getAttribute('r') ?? 0)
    context.beginPath()
    context.arc(x, y, radius, 0, Math.PI * 2)
    if (paint.fill !== 'none') {
      context.globalAlpha = paint.opacity * paint.fillOpacity
      context.fillStyle = paint.fill
      context.fill()
    }
    if (paint.stroke !== 'none') {
      context.globalAlpha = paint.opacity * paint.strokeOpacity
      context.strokeStyle = paint.stroke
      context.lineWidth = paint.strokeWidth
      context.lineCap = paint.strokeLinecap
      context.lineJoin = paint.strokeLinejoin
      context.stroke()
    }
  }

  for (const child of Array.from(element.children)) {
    paintSvgElement(context, child, paint)
  }
  context.restore()
}

function drawPieceVector(context: CanvasRenderingContext2D, piece: PieceCode, squareWidth: number) {
  const parser = new DOMParser()
  const document = parser.parseFromString(getPieceSvg(piece), 'image/svg+xml')
  const svg = document.documentElement
  const viewBox = (svg.getAttribute('viewBox') ?? '0 0 45 45').split(/[\s,]+/).map(Number)
  const [minX, minY, viewWidth, viewHeight] = viewBox
  if (![minX, minY, viewWidth, viewHeight].every(Number.isFinite) || !viewWidth || !viewHeight) return

  context.save()
  context.scale(squareWidth / viewWidth, squareWidth / viewHeight)
  context.translate(-minX, -minY)
  for (const child of Array.from(svg.children)) {
    paintSvgElement(context, child, defaultPaint)
  }
  context.restore()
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
    context.setTransform(ratio, 0, 0, ratio, 0, 0)
    context.clearRect(0, 0, squareWidth, squareWidth)
    drawPieceVector(context, piece, squareWidth)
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
