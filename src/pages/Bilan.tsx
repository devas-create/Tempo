import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useSettings } from '../SettingsProvider'
import { loadGames, type AnalyzedGame } from '../data/games'
import type { ErrorCategory } from '../chess/parse'
import type { MsgKey } from '../i18n'

const CATEGORY_ICONS: Record<ErrorCategory, string> = {
  blunder: '❌',
  mistake: '⚠️',
  inaccuracy: '💡',
}

function fmtPawns(cp: number): string {
  return (cp / 100).toFixed(1)
}

function resultStyle(result: AnalyzedGame['result']): React.CSSProperties {
  if (result === 'win') return { color: 'var(--good)', borderColor: 'var(--good)' }
  if (result === 'loss') return { color: 'var(--bad)', borderColor: 'var(--bad)' }
  return {}
}

export function Bilan() {
  const { t } = useSettings()
  const games = useMemo(() => loadGames().slice().reverse(), [])

  const stats = useMemo(() => {
    const acc: Record<ErrorCategory, number> = { blunder: 0, mistake: 0, inaccuracy: 0 }
    for (const g of games) for (const e of g.errors) acc[e.category]++
    return acc
  }, [games])

  if (games.length === 0) {
    return (
      <main className="page">
        <h1 style={{ fontSize: 36 }}>{t('nav.bilan')}</h1>
        <p className="muted">{t('bilan.empty')}</p>
        <div>
          <Link className="btn" to="/import">
            {t('import.start')}
          </Link>
        </div>
      </main>
    )
  }

  const statCards: { key: ErrorCategory; label: MsgKey }[] = [
    { key: 'blunder', label: 'bilan.blunders' },
    { key: 'mistake', label: 'bilan.mistakes' },
    { key: 'inaccuracy', label: 'bilan.inaccuracies' },
  ]

  return (
    <main className="page">
      <div>
        <h1 style={{ fontSize: 36 }}>{t('nav.bilan')}</h1>
        <p className="muted" style={{ margin: 0 }}>
          {games.length} {t('bilan.games')} — {t('home.b3')}
        </p>
      </div>

      <div className="row" style={{ gap: 12 }}>
        {statCards.map(({ key, label }) => (
          <section key={key} className="card" style={{ flex: '1 1 160px' }}>
            <div style={{ font: '700 30px Space Grotesk' }}>{stats[key]}</div>
            <span className="muted" style={{ fontSize: 14 }}>
              {t(label)}
            </span>
          </section>
        ))}
      </div>

      <div className="grid3">
        {games.map((g) => {
          const worst = g.errors.slice().sort((a, b) => b.lossCp - a.lossCp)[0]
          return (
            <div key={g.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <span className="pill" style={resultStyle(g.result)}>
                  {t(`bilan.${g.result}` as MsgKey)}
                </span>
                <span className="muted" style={{ fontSize: 14 }}>
                  {new Date(g.date).toLocaleDateString()}
                </span>
              </div>
              <h2 style={{ fontSize: 18, margin: 0 }}>
                {g.color === 'white' ? '♔' : '♚'} {t('bilan.against')} {g.opponent}
              </h2>
              <div className="row" style={{ gap: 14, fontSize: 14 }}>
                {(['blunder', 'mistake', 'inaccuracy'] as const).map((cat) => (
                  <span key={cat}>
                    {CATEGORY_ICONS[cat]} {g.errors.filter((e) => e.category === cat).length}
                  </span>
                ))}
              </div>
              {worst && (
                <p className="muted" style={{ margin: 0, fontSize: 14 }}>
                  {t('bilan.worst')} :{' '}
                  <b style={{ fontFamily: 'JetBrains Mono, monospace' }}>{worst.san}</b> (−{fmtPawns(worst.lossCp)})
                </p>
              )}
              {g.url && (
                <a
                  href={g.url}
                  target="_blank"
                  rel="noreferrer"
                  className="muted"
                  style={{ fontSize: 14, marginTop: 'auto' }}
                >
                  {t('bilan.open')} ↗
                </a>
              )}
            </div>
          )
        })}
      </div>
    </main>
  )
}
