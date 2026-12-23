import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useSettings } from '../SettingsProvider'
import { loadGames } from '../data/games'
import { buildOpeningReport, type OpeningReport } from '../analysis/openings'

export function Openings() {
  const { s, t } = useSettings()
  const [sort, setSort] = useState<'played' | 'errors'>('played')
  const reports = useMemo(
    () => buildOpeningReport(loadGames().filter((game) => game.allSans?.length || game.moves?.length)),
    [],
  )

  const list: OpeningReport[] = sort === 'played'
    ? reports
    : reports.slice().sort((a, b) => b.errorRate - a.errorRate || b.games - a.games)

  return (
    <main className="page">
      <div>
        <h1 style={{ fontSize: 36 }}>{t('op.title')}</h1>
        <p className="muted" style={{ maxWidth: 680 }}>{t('op.intro')}</p>
      </div>

      {reports.length === 0 ? (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <p className="muted" style={{ margin: 0 }}>{t('op.empty')}</p>
          <Link className="btn" to="/import" style={{ alignSelf: 'flex-start' }}>{t('home.cta')}</Link>
        </div>
      ) : (
        <>
          <div className="row" style={{ gap: 8 }}>
            {([['played', 'op.sort.played'], ['errors', 'op.sort.errors']] as const).map(([value, key]) => (
              <button
                key={value}
                aria-pressed={sort === value}
                onClick={() => setSort(value)}
                className={'btn ' + (sort === value ? '' : 'ghost')}
                style={{ borderRadius: 99, padding: '8px 16px', fontSize: 14 }}
              >
                {t(key)}
              </button>
            ))}
          </div>

          <div className="grid3">
            {list.map((report) => (
              <div key={report.key} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <h2 style={{ fontSize: 20, margin: 0 }}>{report.name[s.lang]}</h2>
                  {report.eco && <span className="pill">{report.eco}</span>}
                </div>
                <span className="muted" style={{ fontSize: 14 }}>
                  {report.games} {t('op.games')} · <b style={{ color: 'var(--ink)' }}>{report.wins}</b> {t('op.wins')} · {report.draws} {t('op.draws')} · {report.losses} {t('op.losses')}
                </span>
                <span className="muted" style={{ fontSize: 14 }}>
                  {report.errors} {t('op.errorsInOpening')}{report.blunders > 0 ? ` · ${report.blunders} ${t('op.blunders')}` : ''}
                </span>
                {report.worst && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: 10, borderRadius: 9, background: 'var(--bg)', border: '1px solid var(--line)' }}>
                    <b style={{ fontSize: 13 }}>{t('op.worst')}</b>
                    <span className="muted" style={{ fontSize: 13 }}>
                      {report.worst.san}{report.worst.bestSan ? ` — ${t('op.bestWas')} ${report.worst.bestSan}` : ''}
                    </span>
                  </div>
                )}
                {report.worst && (
                  <Link
                    to={`/parties/${report.worst.gameId}`}
                    style={{ marginTop: 'auto', fontWeight: 600, color: 'var(--accent)', fontSize: 14 }}
                  >
                    {t('op.reviewGame')}
                  </Link>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </main>
  )
}
