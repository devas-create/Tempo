import { useEffect, useRef, useState } from 'react'
import { useSettings } from '../SettingsProvider'
import { boardThemes, type BoardTheme } from '../settings'
import { loadVectorPiece, drawVectorPiece, type PieceStyle, type VectorPiece } from '../components/pieceVectorRenderer'

// Page de test jetable : compare des variantes de couleur et de taille des pièces, dessinées avec le même code que l'app.
const OUTLINE = { whiteStroke: '#0B1117', blackStroke: '#F1F5F7' }
const VARIANTS: { id: string; title: string; style: PieceStyle }[] = [
  { id: '1', title: '1 — Actuel (celui de l’app)', style: {} },
  { id: '2', title: '2 — Contour un peu plus épais', style: { strokeScale: 1.35 } },
  { id: '3', title: '3 — Blanc ivoire, noir bleuté, contour épais', style: { strokeScale: 1.35, whiteFill: '#FFFBF0', blackFill: '#10161E', ...OUTLINE } },
  { id: '4', title: '4 — Blanc pur, noir pur, contour épais', style: { strokeScale: 1.35, whiteFill: '#FFFFFF', blackFill: '#000000', ...OUTLINE } },
  { id: '5', title: '5 — Pièces plus grandes, contour épais', style: { strokeScale: 1.35, scale: 1.12 } },
  { id: '6', title: '6 — Plat (sans ombrage), grandes, contour épais', style: { flat: true, strokeScale: 1.35, scale: 1.12, whiteFill: '#FFFFFF', blackFill: '#10161E', ...OUTLINE } },
  { id: '7', title: '7 — Doux : crème et gris-bleu foncé, plat', style: { flat: true, strokeScale: 1.2, whiteFill: '#FBF6EA', blackFill: '#27323E', whiteStroke: '#27323E', blackStroke: '#E9EEF2' } },
]
const ORDER = ['K', 'Q', 'R', 'B', 'N', 'P']

function VariantBoard({ style, pieces, theme }: { style: PieceStyle; pieces: Map<string, VectorPiece | null>; theme: BoardTheme }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const colors = boardThemes[theme]
    const cell = 100
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ;(['w', 'b'] as const).forEach((side, row) => {
      ORDER.forEach((type, col) => {
        ctx.fillStyle = (row + col) % 2 === 0 ? colors.light : colors.dark
        ctx.fillRect(col * cell, row * cell, cell, cell)
        const piece = pieces.get(side + type)
        if (!piece) return
        ctx.save()
        ctx.translate(col * cell, row * cell)
        drawVectorPiece(ctx, piece, cell, side, style, false)
        ctx.restore()
      })
    })
  }, [style, pieces, theme])
  return <canvas ref={ref} width={600} height={200} style={{ width: '100%', maxWidth: 480, height: 'auto', display: 'block', borderRadius: 8 }} />
}

export function PiecesTest() {
  const { s } = useSettings()
  const [theme, setTheme] = useState<BoardTheme>(s.board)
  const [pieces, setPieces] = useState<Map<string, VectorPiece | null>>(new Map())
  useEffect(() => {
    const codes = ['w', 'b'].flatMap((side) => ORDER.map((type) => side + type))
    void Promise.all(codes.map(async (code) => [code, await loadVectorPiece(code)] as const)).then((entries) => setPieces(new Map(entries)))
  }, [])
  return (
    <main className="page">
      <h1 style={{ fontSize: 28 }}>Test des couleurs des pièces</h1>
      <p className="muted">
        Regarde dans Samsung Internet (en « site sombre », comme d’habitude) et dis-moi le ou les numéros que tu préfères.
        Ligne du haut : pièces blanches, ligne du bas : noires. Tu peux aussi changer la couleur du plateau pour voir si le choix tient.
      </p>
      <label style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, fontSize: 14 }}>
        <span className="muted">Plateau</span>
        <select value={theme} onChange={(event) => setTheme(event.target.value as BoardTheme)} style={{ padding: '8px 10px', borderRadius: 10 }}>
          {(Object.keys(boardThemes) as BoardTheme[]).map((key) => <option key={key} value={key}>{key}</option>)}
        </select>
      </label>
      {VARIANTS.map((variant) => (
        <section key={variant.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h2 style={{ fontSize: 17 }}>{variant.title}</h2>
          <VariantBoard style={variant.style} pieces={pieces} theme={theme} />
        </section>
      ))}
    </main>
  )
}
