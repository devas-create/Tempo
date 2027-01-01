import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useSettings } from '../SettingsProvider'
import { loadGames } from '../data/games'
import { buildOpeningReport, type OpeningReport } from '../analysis/openings'
import { buildRepertoire } from '../analysis/repertoire'
import { localSan } from '../analysis/explanationText'

export function Openings() {
  const { s, t } = useSettings()
  const [sort, setSort] = useState<'played' | 'errors'>('played')
  const reports = useMemo(
    () => buildOpeningReport(loadGames().filter((game) => game.allSans?.length || game.moves?.length)),
    [],
  )
  const repertoire = useMemo(() => buildRepertoire(loadGames()), [])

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
                      {localSan(s.lang, report.worst.san)}{report.worst.bestSan ? ` — ${t('op.bestWas')} ${localSan(s.lang, report.worst.bestSan)}` : ''}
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

      {repertoire.length > 0 && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div>
            <h2 style={{ fontSize: 24, margin: 0 }}>{t('op.repertoire.title')}</h2>
            <p className="muted" style={{ maxWidth: 680 }}>{t('op.repertoire.intro')}</p>
          </div>
          <div className="grid3">
            {repertoire.map((line) => (
              <div key={line.key} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <h3 style={{ fontSize: 16, margin: 0 }}>{line.sans.map((san) => localSan(s.lang, san)).join(' ')} → {localSan(s.lang, line.playedSan)}</h3>
                <span className="muted" style={{ fontSize: 14 }}>
                  {t(line.color === 'white' ? 'op.repertoire.white' : 'op.repertoire.black')} · {line.games} {t('op.games')} · <b style={{ color: 'var(--ink)' }}>{line.wins}</b> {t('op.wins')} · {line.draws} {t('op.draws')} · {line.losses} {t('op.losses')}
                </span>
                <Link
                  to="/exercices"
                  style={{ marginTop: 'auto', fontWeight: 600, color: 'var(--accent)', fontSize: 14 }}
                >
                  {t('op.repertoire.review')}
                </Link>
              </div>
            ))}
          </div>
        </section>
      )}
    </main>
  )
}
