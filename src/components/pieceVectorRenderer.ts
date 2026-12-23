// Dessine un jeu de pièces SVG directement avec l'API canvas (Path2D), sans passer par une image.
// Sur Samsung Internet en « site sombre », une image SVG est recolorée (pièces grises) alors que ce qui est
// dessiné par l'API canvas ne l'est pas : c'est ce que montrent les pages de test.
//
// Prend en charge ce que contient le jeu Merida : <path>, <circle>, remplissage uni ou dégradé linéaire,
// contour, rendu « evenodd ». Un élément ou un attribut inconnu est ignoré, jamais une erreur.

export const PIECE_SET = 'cburnett'
const PIECE_CODES = ['wK', 'wQ', 'wR', 'wB', 'wN', 'wP', 'bK', 'bQ', 'bR', 'bB', 'bN', 'bP'] as const

type Paint = { kind: 'color'; value: string } | { kind: 'gradient'; id: string } | null

interface Shape {
  path: Path2D
  fill: Paint
  stroke: string | null
  strokeWidth: number
  lineJoin: CanvasLineJoin
  lineCap: CanvasLineCap
  fillRule: CanvasFillRule
}

interface GradientDef {
  x1: number
  y1: number
  x2: number
  y2: number
  stops: { offset: number; color: string }[]
  transform: DOMMatrix | null
}

export interface VectorPiece {
  size: number
  shapes: Shape[]
  gradients: Map<string, GradientDef>
}

function colorWithOpacity(color: string, opacity: number): string {
  const hex = color.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)
  if (!hex || opacity >= 1) return color
  const full = hex[1].length === 3 ? hex[1].split('').map((c) => c + c).join('') : hex[1]
  const n = parseInt(full, 16)
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${opacity})`
}

function paintOf(value: string | null): Paint {
  if (!value || value === 'none') return null
  const url = value.match(/^url\(#([^)]+)\)$/)
  return url ? { kind: 'gradient', id: url[1] } : { kind: 'color', value }
}

/** Valeur d'un attribut de présentation, héritée des groupes parents comme dans un vrai SVG. */
function inherited(el: Element, name: string): string | null {
  for (let node: Element | null = el; node && node.nodeName !== 'svg'; node = node.parentElement) {
    if (node.hasAttribute(name)) return node.getAttribute(name)
  }
  return null
}

/** Lit un fichier SVG de pièce. Renvoie null si le contenu n'est pas un SVG exploitable. */
export function parsePieceSvg(text: string): VectorPiece | null {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml')
  const root = doc.documentElement
  if (!root || root.nodeName !== 'svg' || doc.querySelector('parsererror')) return null
  const box = (root.getAttribute('viewBox') ?? '').split(/[\s,]+/).map(Number)
  if (box.length !== 4 || box.some((n) => !Number.isFinite(n)) || box[0] !== 0 || box[1] !== 0 || box[2] !== box[3] || box[2] <= 0) return null
  const rootRule = root.getAttribute('fill-rule') === 'evenodd' ? 'evenodd' : 'nonzero'

  const gradients = new Map<string, GradientDef>()
  for (const el of Array.from(root.querySelectorAll('linearGradient'))) {
    const id = el.getAttribute('id')
    if (!id) continue
    const transform = el.getAttribute('gradientTransform')
    let matrix: DOMMatrix | null = null
    if (transform) {
      try { matrix = new DOMMatrix(transform) } catch { matrix = null }
    }
    gradients.set(id, {
      x1: Number(el.getAttribute('x1') ?? 0),
      y1: Number(el.getAttribute('y1') ?? 0),
      x2: Number(el.getAttribute('x2') ?? 1),
      y2: Number(el.getAttribute('y2') ?? 0),
      transform: matrix,
      stops: Array.from(el.querySelectorAll('stop')).map((stop) => ({
        offset: Number(stop.getAttribute('offset') ?? 0),
        color: colorWithOpacity(stop.getAttribute('stop-color') ?? '#000', Number(stop.getAttribute('stop-opacity') ?? 1)),
      })),
    })
  }

  const shapes: Shape[] = []
  for (const el of Array.from(root.querySelectorAll('path, circle'))) {
    let path: Path2D
    if (el.nodeName === 'path') {
      const d = el.getAttribute('d')
      if (!d) continue
      path = new Path2D(d)
    } else {
      const r = Number(el.getAttribute('r') ?? 0)
      if (!(r > 0)) continue
      path = new Path2D()
      path.arc(Number(el.getAttribute('cx') ?? 0), Number(el.getAttribute('cy') ?? 0), r, 0, Math.PI * 2)
    }
    const join = inherited(el, 'stroke-linejoin')
    const cap = inherited(el, 'stroke-linecap')
    const fill = inherited(el, 'fill')
    const stroke = inherited(el, 'stroke')
    const rule = inherited(el, 'fill-rule')
    shapes.push({
      path,
      // Sans attribut fill, le SVG remplit en noir.
      fill: fill === null ? { kind: 'color', value: '#000000' } : paintOf(fill),
      stroke: stroke && stroke !== 'none' ? stroke : null,
      strokeWidth: Number(inherited(el, 'stroke-width') ?? 1),
      lineJoin: join === 'round' || join === 'bevel' ? join : 'miter',
      lineCap: cap === 'round' || cap === 'square' ? cap : 'butt',
      fillRule: rule === 'evenodd' ? 'evenodd' : rule === 'nonzero' ? 'nonzero' : rootRule,
    })
  }
  return shapes.length > 0 ? { size: box[2], shapes, gradients } : null
}

/** Réglages de contraste : un navigateur qui assombrit les pages rend les pièces pâles, des aplats et des contours épais restent lisibles. */
export interface PieceStyle {
  /** Supprime l'ombrage en dégradé : il ne reste que le remplissage et le contour. */
  flat?: boolean
  /** Multiplie l'épaisseur des contours. */
  strokeScale?: number
  /** Taille de la pièce dans sa case (1 = taille du dessin d'origine). */
  scale?: number
  /** Opacité de l'ombrage en dégradé (1 = d'origine, 0 = aucun). */
  shadeOpacity?: number
  /** Repasse l'ombrage plusieurs fois pour le renforcer. */
  shadePasses?: number
  /** Réglages d'ombrage propres à un camp (priment sur les réglages communs). */
  whiteShadeOpacity?: number
  blackShadeOpacity?: number
  blackShadePasses?: number
  /** Teinte de l'ombrage (remplace le gris-bleu d'origine, la transparence est conservée). */
  whiteShadeColor?: string
  blackShadeColor?: string
  /** Relief : le remplissage s'éclaircit en haut et s'assombrit en bas (0 = aucun, 0.3 = marqué). */
  relief?: number
  /** Ombre portée sous la pièce (0 = aucune, 1 = nette). */
  dropShadow?: number
  whiteFill?: string
  blackFill?: string
  whiteStroke?: string
  blackStroke?: string
}

/** Éclaircit (amount > 0) ou assombrit (amount < 0) une couleur hexadécimale ; toute autre couleur est rendue telle quelle. */
function tint(color: string, amount: number): string {
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim())
  if (!match) return color
  const hex = match[1].length === 3 ? match[1].split('').map((c) => c + c).join('') : match[1]
  const channel = (index: number) => {
    const value = parseInt(hex.slice(index * 2, index * 2 + 2), 16)
    const next = amount >= 0 ? value + (255 - value) * amount : value * (1 + amount)
    return Math.round(Math.min(255, Math.max(0, next)))
  }
  return `rgb(${channel(0)},${channel(1)},${channel(2)})`
}

/** Remplace la teinte d'une couleur de dégradé par `hex` en gardant sa transparence. */
function retint(color: string, hex: string): string {
  const alpha = /^rgba\([^,]+,[^,]+,[^,]+,([\d.]+)\)$/.exec(color)?.[1]
  const match = /^#([0-9a-f]{6})$/i.exec(hex)
  if (!alpha || !match) return alpha ? color : hex
  const n = parseInt(match[1], 16)
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`
}

/** Style des pièces de l'app. */
export const PIECE_STYLE: PieceStyle = {}

/** Dessine la pièce dans un carré de `pixels` pixels de côté. */
export function drawVectorPiece(
  ctx: CanvasRenderingContext2D,
  piece: VectorPiece,
  pixels: number,
  side: 'w' | 'b' = 'w',
  style: PieceStyle = PIECE_STYLE,
  clear = true,
) {
  const fillOverride = side === 'w' ? style.whiteFill : style.blackFill
  const strokeOverride = side === 'w' ? style.whiteStroke : style.blackStroke
  ctx.save()
  if (clear) ctx.clearRect(0, 0, pixels, pixels)
  const scale = style.scale ?? 1
  if (scale !== 1) {
    ctx.translate((pixels * (1 - scale)) / 2, (pixels * (1 - scale)) / 2)
    ctx.scale(scale, scale)
  }
  ctx.scale(pixels / piece.size, pixels / piece.size)
  for (const shape of piece.shapes) {
    if (style.flat && shape.fill?.kind === 'gradient' && !shape.stroke) continue
    const shadeAlpha = shape.fill?.kind === 'gradient' ? ((side === 'w' ? style.whiteShadeOpacity : style.blackShadeOpacity) ?? style.shadeOpacity ?? 1) : 1
    if (shadeAlpha <= 0) continue
    ctx.globalAlpha = shadeAlpha
    if (shape.fill) {
      if (shape.fill.kind === 'color') {
        const base = fillOverride ?? shape.fill.value
        const relief = style.relief ?? 0
        if (relief > 0) {
          const lit = ctx.createLinearGradient(0, 4, 0, piece.size - 4)
          lit.addColorStop(0, tint(base, relief))
          lit.addColorStop(0.5, base)
          lit.addColorStop(1, tint(base, -relief * 1.4))
          ctx.fillStyle = lit
        } else {
          ctx.fillStyle = base
        }
        if (shape.stroke && style.dropShadow) {
          ctx.shadowColor = `rgba(0,0,0,${0.45 * style.dropShadow})`
          ctx.shadowBlur = (pixels / piece.size) * 1.6
          ctx.shadowOffsetY = (pixels / piece.size) * 1.1
        }
        ctx.fill(shape.path, shape.fillRule)
        ctx.shadowColor = 'transparent'
      } else {
        const def = piece.gradients.get(shape.fill.id)
        if (def && def.stops.length > 0) {
          const gradient = ctx.createLinearGradient(def.x1, def.y1, def.x2, def.y2)
          const shadeColor = side === 'w' ? style.whiteShadeColor : style.blackShadeColor
          for (const stop of def.stops) gradient.addColorStop(Math.min(1, Math.max(0, stop.offset)), shadeColor ? retint(stop.color, shadeColor) : stop.color)
          ctx.fillStyle = gradient
          for (let pass = 0; pass < ((side === 'b' ? style.blackShadePasses : undefined) ?? style.shadePasses ?? 1); pass++) {
            if (def.transform) {
              // Le dégradé vit dans un repère transformé : on dessine la forme transformée à l'envers puis on remet le repère.
              const moved = new Path2D()
              moved.addPath(shape.path, def.transform.inverse())
              ctx.save()
              ctx.transform(def.transform.a, def.transform.b, def.transform.c, def.transform.d, def.transform.e, def.transform.f)
              ctx.fill(moved, shape.fillRule)
              ctx.restore()
            } else {
              ctx.fill(shape.path, shape.fillRule)
            }
          }
        }
      }
    }
    ctx.globalAlpha = 1
    if (shape.stroke) {
      ctx.strokeStyle = strokeOverride ?? shape.stroke
      ctx.lineWidth = shape.strokeWidth * (style.strokeScale ?? 1)
      ctx.lineJoin = shape.lineJoin
      ctx.lineCap = shape.lineCap
      ctx.stroke(shape.path)
    }
  }
  ctx.restore()
}

const cache = new Map<string, Promise<VectorPiece | null>>()
const ready = new Map<string, VectorPiece | null>()

/** Pièce déjà chargée, disponible immédiatement ; undefined tant que le chargement n'est pas fini. */
export function peekVectorPiece(code: string): VectorPiece | null | undefined {
  return ready.get(code)
}

/** Charge (une seule fois) une pièce du jeu. Renvoie null si le fichier est absent ou illisible. */
export function loadVectorPiece(code: string): Promise<VectorPiece | null> {
  let pending = cache.get(code)
  if (!pending) {
    pending = fetch(`${import.meta.env.BASE_URL}pieces/${PIECE_SET}/${code}.svg`)
      .then((response) => (response.ok ? response.text() : null))
      .then((text) => (text ? parsePieceSvg(text) : null))
      .catch(() => null)
      .then((piece) => {
        ready.set(code, piece)
        return piece
      })
    cache.set(code, pending)
  }
  return pending
}

export function preloadVectorPieces() {
  for (const code of PIECE_CODES) void loadVectorPiece(code)
}
