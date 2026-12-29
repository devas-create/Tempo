import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { detectSkillDiagnostics, missedPositions, UNCERTAIN_THEMES, type SkillDiagnostic } from '../analysis/skillDiagnostics'
import { getSkillTheme } from '../analysis/skillTaxonomy'
import { LICHESS_ANGLE, PUZZLE_THEMES } from '../analysis/puzzleSelection'
import type { AnalyzedGame } from '../data/games'

/** Sous ce nombre d'occasions manquées, on ne désigne rien. */
const MIN_MISSED = 2

/** Le motif à travailler : une difficulté récurrente d'abord, sinon le plus souvent manqué. */
export function pickFocus(diagnostics: SkillDiagnostic[]): SkillDiagnostic | undefined {
  const rank = (d: SkillDiagnostic) => (d.evidence === 'recurring' ? 1 : 0)
  return diagnostics
    .filter((d) => d.missed >= MIN_MISSED && !UNCERTAIN_THEMES.has(d.themeId))
    .sort((a, b) => rank(b) - rank(a) || b.missed - a.missed || (b.missedRate ?? 0) - (a.missedRate ?? 0))[0]
}

export function FocusCard({ games, lang }: { games: AnalyzedGame[]; lang: 'fr' | 'en' }) {
  const focus = useMemo(() => pickFocus(detectSkillDiagnostics(games)), [games])
  if (!focus) return null
  const fr = lang === 'fr'
  const name = getSkillTheme(focus.themeId)?.label[lang]
    ?? PUZZLE_THEMES.find((item) => item.angle === LICHESS_ANGLE[focus.themeId])?.[lang]
    ?? focus.themeId
  const positions = missedPositions(games, focus.themeId).slice(0, 3)
  return (
    <section className="card" style={{ borderColor: 'var(--accent)', display: 'flex', flexDirection: 'column', gap: 12 }}>
      <span className="overline">{fr ? 'Ton point à travailler' : 'Your one thing to work on'}</span>
      <h2 className="priority-title">{name}</h2>
      <p style={{ margin: 0 }}>
        {fr
          ? `Ratée ${focus.missed} fois sur ${focus.opportunities} occasions repérées.`
          : `Missed ${focus.missed} times out of ${focus.opportunities} chances spotted.`}
        {focus.evidence !== 'recurring' && (
          <span className="muted">{fr ? ' Premier indice, à confirmer avec plus de parties.' : ' Early signal, to be confirmed with more games.'}</span>
        )}
      </p>
      <div className="chip-row">
        {positions.map((p) => (
          <Link className="chip" key={`${p.gameId}-${p.ply}`} to={`/parties/${encodeURIComponent(p.gameId)}?coup=${p.ply}`}>
            {fr ? 'Contre' : 'vs'} {p.opponent}, {fr ? 'coup' : 'move'} {Math.floor(p.ply / 2) + 1}
          </Link>
        ))}
      </div>
      <Link className="btn" style={{ alignSelf: 'flex-start' }} to={`/puzzles?theme=${LICHESS_ANGLE[focus.themeId]}`}>
        {fr ? 'Travailler ça' : 'Practise this'}
      </Link>
    </section>
  )
}
