import { sparklinePath } from '../analysis/metrics'
import type { DomainScore } from '../analysis/metrics'

export function Sparkline({ values }: { values: number[] }) {
  const d = sparklinePath(values, 100, 28)
  if (!d) {
    return (
      <svg viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true" style={{ width: 120, height: 28, overflow: 'visible' }}>
        <path d="M0 14 L100 14" fill="none" style={{ stroke: 'var(--line)', strokeWidth: 1, vectorEffect: 'non-scaling-stroke' }} />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true" style={{ width: 120, height: 28, overflow: 'visible' }}>
      <path d="M0 14 L100 14" fill="none" style={{ stroke: 'var(--line)', strokeWidth: 1, vectorEffect: 'non-scaling-stroke' }} />
      <path d={d} fill="none" style={{ stroke: 'var(--accent)', strokeWidth: 1.8, strokeLinejoin: 'round', vectorEffect: 'non-scaling-stroke' }} />
    </svg>
  )
}

export function RatingChart({
  series,
  peakLabel,
  lang,
}: {
  series: { date: number; rating: number }[]
  peakLabel: string
  lang: string
}) {
  const width = 1000
  const height = 300
  if (series.length < 2) return null
  const ratings = series.map((s) => s.rating)
  const min = Math.min(...ratings)
  const max = Math.max(...ratings)
  const span = max - min || 1
  const x = (i: number) => (i / (series.length - 1)) * width
  const y = (r: number) => height - 20 - ((r - min) / span) * (height - 60)
  const line = ratings.map((r, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)} ${y(r).toFixed(1)}`).join(' ')
  const area = `${line} L${width} ${height} L0 ${height} Z`
  const grid = [0.25, 0.5, 0.75]
    .map((f) => `M0 ${height * f} L${width} ${height * f}`)
    .join(' ')
  const peakIndex = ratings.indexOf(max)
  const lastY = y(ratings[series.length - 1])

  const yLabels = [min, min + span / 2, max].map((r) => Math.round(r))
  const peakXPct = (x(peakIndex) / width) * 100
  const peakLabelLeft = Math.min(Math.max(peakXPct, 12), 88)
  const peakTopPct = (y(max) / height) * 100
  const peakLabelAbove = peakTopPct > 20
  const fmt = (d: number) =>
    new Date(d).toLocaleDateString(lang, { month: 'short', year: '2-digit' })
  const xLabels = [series[0].date, series[Math.floor((series.length - 1) / 2)].date, series[series.length - 1].date]

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', gap: 12 }}>
        <div style={{ position: 'relative', width: 40, flex: 'none', height: 260 }}>
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              style={{
                position: 'absolute',
                right: 0,
                top: `${(i / 2) * 100}%`,
                transform: 'translateY(-50%)',
                font: "500 12px 'JetBrains Mono', monospace",
                color: 'var(--muted)',
              }}
            >
              {yLabels[2 - i]}
            </span>
          ))}
        </div>
        <div style={{ position: 'relative', flex: 1, minWidth: 0, height: 260 }}>
          <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible' }}>
            <defs>
              <linearGradient id="tempo-rating-grad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.28" />
                <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path d={grid} fill="none" style={{ stroke: 'var(--line)', strokeWidth: 1, vectorEffect: 'non-scaling-stroke' }} />
            <path d={area} fill="url(#tempo-rating-grad)" />
            <path d={line} fill="none" style={{ stroke: 'var(--accent)', strokeWidth: 2.5, strokeLinejoin: 'round', strokeLinecap: 'round', vectorEffect: 'non-scaling-stroke' }} />
          </svg>
          <span
            style={{
              position: 'absolute',
              left: `${(x(peakIndex) / width) * 100}%`,
              top: `${(y(max) / height) * 100}%`,
              width: 10,
              height: 10,
              borderRadius: '50%',
              border: '2px solid var(--accent)',
              background: 'var(--surface)',
              boxSizing: 'border-box',
              transform: 'translate(-50%, -50%)',
            }}
          />
          <span
            style={{
              position: 'absolute',
              left: `${peakLabelLeft}%`,
              top: peakLabelAbove ? `calc(${peakTopPct}% - 26px)` : `calc(${peakTopPct}% + 14px)`,
              transform: 'translateX(-50%)',
              font: "600 12px 'JetBrains Mono', monospace",
              color: 'var(--muted)',
              whiteSpace: 'nowrap',
            }}
          >
            {peakLabel} {max}
          </span>
          <span
            style={{
              position: 'absolute',
              left: '100%',
              top: `${(lastY / height) * 100}%`,
              width: 12,
              height: 12,
              borderRadius: '50%',
              background: 'var(--accent)',
              transform: 'translate(-50%, -50%)',
            }}
          />
        </div>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', paddingLeft: 52, font: "500 12px 'JetBrains Mono', monospace", color: 'var(--muted)' }}>
        <span>{fmt(xLabels[0])}</span>
        <span>{fmt(xLabels[1])}</span>
        <span>{fmt(xLabels[2])}</span>
      </div>
    </div>
  )
}

export function Radar({
  domains,
  t,
  valueLabel,
}: {
  domains: DomainScore[]
  t: (key: string) => string
  valueLabel?: (d: DomainScore) => string
}) {
  // Un domaine sans observation exploitable (score null) n'a pas de point à tracer.
  const scoredDomains = domains.filter((d): d is DomainScore & { score: number } => d.score !== null)
  // Viewbox plus large que haute et rayon modeste : les libellés disposent de gouttières
  // latérales (~23 % chacune) et ne sortent jamais de l'écran, même à 320 px.
  const size = 400
  const height = 330
  const cx = size / 2
  const cy = height / 2
  const radius = 88
  const n = scoredDomains.length
  const angle = (i: number) => (Math.PI * 2 * i) / n - Math.PI / 2

  const rings = [0.25, 0.5, 0.75, 1]
    .map((f) => {
      const r = radius * f
      return (
        'M' +
        scoredDomains
          .map((_, i) => `${(cx + r * Math.cos(angle(i))).toFixed(1)} ${(cy + r * Math.sin(angle(i))).toFixed(1)}`)
          .join(' L') +
        ' Z'
      )
    })
    .join(' ')
  const spokes = scoredDomains
    .map((_, i) => `M${cx} ${cy} L${(cx + radius * Math.cos(angle(i))).toFixed(1)} ${(cy + radius * Math.sin(angle(i))).toFixed(1)}`)
    .join(' ')
  const points = scoredDomains
    .map((d, i) => {
      const r = (Math.max(4, d.score) / 100) * radius
      return `${(cx + r * Math.cos(angle(i))).toFixed(1)},${(cy + r * Math.sin(angle(i))).toFixed(1)}`
    })
    .join(' ')
  const dots = scoredDomains
    .map((d, i) => {
      const r = (Math.max(4, d.score) / 100) * radius
      return `M${(cx + r * Math.cos(angle(i))).toFixed(1)} ${(cy + r * Math.sin(angle(i))).toFixed(1)} L${(cx + r * Math.cos(angle(i)) + 0.01).toFixed(1)} ${(cy + r * Math.sin(angle(i))).toFixed(1)}`
    })
    .join(' ')

  return (
    <div style={{ width: '100%', maxWidth: 560, margin: '24px auto 0' }}>
      {/* Le ratio vit dans un enfant : un padding en % se calcule sur la largeur du parent, pas sur max-width. */}
      <div style={{ position: 'relative', width: '100%', paddingBottom: `${(height / size) * 100}%`, height: 0 }}>
        <svg viewBox={`0 0 ${size} ${height}`} aria-hidden="true" style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: '100%' }}>
          <path d={rings} fill="none" style={{ stroke: 'var(--line)', strokeWidth: 1 }} />
          <path d={spokes} fill="none" style={{ stroke: 'var(--line)', strokeWidth: 1 }} />
          <polygon points={points} style={{ fill: 'var(--accent)', fillOpacity: 0.22, stroke: 'var(--accent)', strokeWidth: 2, strokeLinejoin: 'round' }} />
          <path d={dots} fill="none" style={{ stroke: 'var(--accent)', strokeWidth: 9, strokeLinecap: 'round' }} />
        </svg>
        {scoredDomains.map((d, i) => {
          const r = radius + 16
          const x = cx + r * Math.cos(angle(i))
          const y = cy + r * Math.sin(angle(i))
          const side = x < cx - 10 ? 'left' : x > cx + 10 ? 'right' : 'middle'
          // Les libellés de gauche finissent à l'ancre, ceux de droite commencent à l'ancre, les autres sont centrés :
          // chacun s'étend à l'opposé du graphique, jamais au travers ni hors de l'écran.
          const tx = side === 'left' ? '-100%' : side === 'right' ? '0' : '-50%'
          const align = side === 'left' ? 'right' : side === 'right' ? 'left' : 'center'
          const maxW = side === 'middle' ? 34 : Math.max(10, ((side === 'left' ? x : size - x) / size) * 100 - 1)
          const label = valueLabel ? valueLabel(d) : String(d.score)
          return (
            <div
              key={d.key}
              style={{
                position: 'absolute',
                left: `${(x / size) * 100}%`,
                top: `${(y / height) * 100}%`,
                transform: `translate(${tx}, -50%)`,
                width: 'max-content',
                maxWidth: `${maxW}%`,
                textAlign: align,
                overflowWrap: 'break-word',
                font: "600 clamp(10px, 3vw, 13px)/1.25 'Inter', sans-serif",
              }}
            >
              <div>{t(`domain.${d.key}`)}</div>
              {label && <div style={{ fontFamily: "'JetBrains Mono', monospace", color: 'var(--muted)', fontWeight: 500 }}>{label}</div>}
            </div>
          )
        })}
      </div>
    </div>
  )
}
