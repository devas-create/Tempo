import { computeTimeStats, MIN_BUCKET_MOVES, type TimeBucket } from '../analysis/timeStats'
import type { AnalyzedGame } from '../data/games'

const LABELS: Record<TimeBucket, { fr: string; en: string }> = {
  thought: { fr: 'En prenant ton temps (plus de 5 s)', en: 'Taking your time (over 5s)' },
  fast: { fr: 'Joués vite (5 s ou moins)', en: 'Played fast (5s or less)' },
  pressed: { fr: 'Pressé à la pendule (moins de 10 % du temps)', en: 'Low on the clock (under 10%)' },
}

export function TimeCard({ games, lang }: { games: AnalyzedGame[]; lang: 'fr' | 'en' }) {
  const stats = computeTimeStats(games)
  const fr = lang === 'fr'
  return (
    <section className="card">
      <h2 className="section-title">{fr ? 'Tes erreurs et la pendule' : 'Your mistakes and the clock'}</h2>
      {stats.games === 0 ? (
        <p className="muted">{fr ? 'Relance un import pour voir cette analyse.' : 'Import your games again to see this.'}</p>
      ) : (
        <>
          {(Object.keys(LABELS) as TimeBucket[]).map((bucket) => {
            const { moves, errors } = stats[bucket]
            return (
              <div className="ranking-row" key={bucket}>
                <span className="ranking-name">{LABELS[bucket][lang]}</span>
                <span className="mono strong">
                  {moves >= MIN_BUCKET_MOVES ? `${Math.round((errors / moves) * 100)} %` : '—'}
                </span>
                <span className="muted-inline">
                  {errors} {fr ? 'erreurs sur' : 'mistakes in'} {moves} {fr ? 'coups' : 'moves'}
                </span>
              </div>
            )
          })}
          <p className="muted">
            {fr
              ? `Part de coups qui sont de grosses erreurs, après l’ouverture (${stats.games} parties). Pas de pourcentage sous ${MIN_BUCKET_MOVES} coups.`
              : `Share of moves that are serious mistakes, after the opening (${stats.games} games). No percentage under ${MIN_BUCKET_MOVES} moves.`}
          </p>
        </>
      )}
    </section>
  )
}
