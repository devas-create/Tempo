import { useEffect, useRef, useState } from 'react'
import { loadVectorPiece, drawVectorPiece, type PieceStyle, type VectorPiece } from '../components/pieceVectorRenderer'

// Page de test jetable : compare des réglages de contraste des pièces, dessinées avec le même code que l'app.
const VARIANTS: { id: string; title: string; style: PieceStyle }[] = [
  { id: '1', title: '1 — Actuel (celui de l’app)', style: {} },
  { id: '2', title: '2 — Sans ombrage', style: { flat: true } },
  { id: '3', title: '3 — Sans ombrage, contour plus épais', style: { flat: true, strokeScale: 1.7 } },
  { id: '4', title: '4 — Blanc et noir purs, contour épais', style: { flat: true, strokeScale: 1.7, whiteFill: '#ffffff', blackFill: '#000000', whiteStroke: '#000000', blackStroke: '#ffffff' } },
  { id: '5', title: '5 — Blanc et noir purs, contour très épais', style: { flat: true, strokeScale: 2.5, whiteFill: '#ffffff', blackFill: '#000000', whiteStroke: '#000000', blackStroke: '#ffffff' } },
  { id: '6', title: '6 — Avec ombrage, contour très épais, noir pur', style: { strokeScale: 2.2, blackFill: '#000000', whiteStroke: '#000000', blackStroke: '#ffffff' } },
]
const ORDER = ['K', 'Q', 'R', 'B', 'N', 'P']
const LIGHT = '#E3EEF0'
const DARK = '#4F8793'

function VariantBoard({ style, pieces }: { style: PieceStyle; pieces: Map<string, VectorPiece | null> }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const cell = 100
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ;(['w', 'b'] as const).forEach((side, row) => {
      ORDER.forEach((type, col) => {
        ctx.fillStyle = (row + col) % 2 === 0 ? LIGHT : DARK
        ctx.fillRect(col * cell, row * cell, cell, cell)
        const piece = pieces.get(side + type)
        if (!piece) return
        ctx.save()
        ctx.translate(col * cell, row * cell)
        drawVectorPiece(ctx, piece, cell, side, style, false)
        ctx.restore()
      })
    })
  }, [style, pieces])
  return <canvas ref={ref} width={600} height={200} style={{ width: '100%', maxWidth: 480, height: 'auto', display: 'block', borderRadius: 8 }} />
}

export function PiecesTest() {
  const [pieces, setPieces] = useState<Map<string, VectorPiece | null>>(new Map())
  useEffect(() => {
    const codes = ['w', 'b'].flatMap((side) => ORDER.map((type) => side + type))
    void Promise.all(codes.map(async (code) => [code, await loadVectorPiece(code)] as const)).then((entries) => setPieces(new Map(entries)))
  }, [])
  return (
    <main className="page">
      <h1 style={{ fontSize: 28 }}>Test du contraste des pièces</h1>
      <p className="muted">
        Passe Samsung Internet en « site sombre », recharge cette page, puis dis-moi le numéro de la variante où tu distingues le mieux
        les pièces blanches des noires (ligne du haut : blanches, ligne du bas : noires). Dis aussi si aucune ne va.
      </p>
      {VARIANTS.map((variant) => (
        <section key={variant.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h2 style={{ fontSize: 17 }}>{variant.title}</h2>
          <VariantBoard style={variant.style} pieces={pieces} />
        </section>
      ))}
    </main>
  )
}
