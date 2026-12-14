import { useMemo } from 'react'

export interface Arrow {
  from: string
  to: string
  color: string
}

const GLYPH: Record<string, string> = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' }

function parse(fen: string): (string | null)[][] {
  return fen
    .split(' ')[0]
    .split('/')
    .map((r) => {
      const row: (string | null)[] = []
      for (const ch of r) {
        if (/\d/.test(ch)) for (let i = 0; i < Number(ch); i++) row.push(null)
        else row.push(ch)
      }
      return row
    })
}

function center(name: string, flip: boolean): [number, number] {
  const f = 'abcdefgh'.indexOf(name[0])
  const rk = Number(name[1])
  return [(flip ? 7 - f : f) * 100 + 50, (flip ? rk - 1 : 8 - rk) * 100 + 50]
}

function arrowGeom(a: Arrow, flip: boolean) {
  const [px, py] = center(a.from, flip)
  const [qx, qy] = center(a.to, flip)
  const dx = qx - px
  const dy = qy - py
  const len = Math.hypot(dx, dy) || 1
  const ux = dx / len
  const uy = dy / len
  const tip = [qx - ux * 12, qy - uy * 12]
  const base = [tip[0] - ux * 38, tip[1] - uy * 38]
  const f = (n: number) => n.toFixed(1)
  return {
    x1: f(px + ux * 30),
    y1: f(py + uy * 30),
    x2: f(base[0]),
    y2: f(base[1]),
    head: `${f(tip[0])},${f(tip[1])} ${f(base[0] - uy * 22)},${f(base[1] + ux * 22)} ${f(base[0] + uy * 22)},${f(base[1] - ux * 22)}`,
  }
}

export function Board({
  fen,
  flip = false,
  highlight = [],
  arrows = [],
  onSquare,
}: {
  fen: string
  flip?: boolean
  highlight?: string[]
  arrows?: Arrow[]
  onSquare?: (square: string) => void
}) {
  const grid = useMemo(() => parse(fen), [fen])
  const squares = []
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const rr = flip ? 7 - r : r
      const ff = flip ? 7 - f : f
      const piece = grid[rr][ff]
      const name = 'abcdefgh'[ff] + (8 - rr)
      const dark = (rr + ff) % 2 === 1
      const white = piece && piece === piece.toUpperCase()
      squares.push(
        <div
          key={name}
          onClick={onSquare ? () => onSquare(name) : undefined}
          style={{
            position: 'relative',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            minWidth: 0,
            background: dark ? 'var(--sqD)' : 'var(--sqL)',
            cursor: onSquare ? 'pointer' : undefined,
          }}
        >
          {highlight.includes(name) && <div style={{ position: 'absolute', inset: 0, background: 'rgba(246,200,70,0.5)' }} />}
          {f === 0 && <span className="sq-label" style={{ top: 2, left: 4 }}>{8 - rr}</span>}
          {r === 7 && <span className="sq-label" style={{ bottom: 1, right: 4 }}>{'abcdefgh'[ff]}</span>}
          {piece && (
            <span
              style={{
                position: 'relative',
                fontSize: '10.5cqw',
                lineHeight: 1,
                fontFamily: "'Segoe UI Symbol','Noto Sans Symbols 2','DejaVu Sans',sans-serif",
                color: white ? 'var(--pw)' : 'var(--pb)',
                textShadow: white
                  ? '0 0 1px #000,0 0 2px #000,0 1px 2px rgba(0,0,0,.6)'
                  : '0 0 1px rgba(255,255,255,.85),0 0 2px rgba(255,255,255,.5)',
              }}
            >
              {GLYPH[piece.toLowerCase()] + '︎'}
            </span>
          )}
        </div>,
      )
    }
  }
  return (
    <div style={{ position: 'relative', containerType: 'inline-size', width: '100%' }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8,minmax(0,1fr))', aspectRatio: '1', borderRadius: 10, overflow: 'hidden' }}>
        {squares}
      </div>
      {arrows.map((a, i) => {
        const g = arrowGeom(a, flip)
        return (
          <svg key={i} viewBox="0 0 800 800" aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}>
            <line x1={g.x1} y1={g.y1} x2={g.x2} y2={g.y2} style={{ stroke: a.color, strokeWidth: 16, opacity: 0.92 }} />
            <polygon points={g.head} style={{ fill: a.color, opacity: 0.92 }} />
          </svg>
        )
      })}
    </div>
  )
}
