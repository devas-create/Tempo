import { useMemo, useState } from 'react'
import { UNCERTAIN_THEMES } from '../analysis/skillDiagnostics'
import { Link } from 'react-router-dom'
import { useSettings } from '../SettingsProvider'
import { biggestLeak, buildThemeBoard, ERROR_DROP, type GroupKey, type SituationRow } from '../analysis/themeBoard'
import { getSkillTheme, skillFamilies } from '../analysis/skillTaxonomy'
import type { AnalyzedGame } from '../data/games'
import { localSan } from '../analysis/explanationText'

const TEXT = {
  fr: {
    title: 'Par thème', recent: 'Les 30 dernières', all: 'Toutes les analysées', none: 'Analyse des parties pour remplir ce tableau.',
    base: 'Ta moyenne : {rate} de coups sont des erreurs sérieuses ({moves} coups, {games} parties).',
    leak: 'Ta plus grosse fuite : {name}. {rate} d’erreurs, contre {ref} attendus.',
    noLeak: 'Aucune faiblesse particulière ne ressort : dans ces situations, rien ne te distingue nettement de tes adversaires.',
    weak: 'Point faible', strong: 'Point fort', normal: 'Comme tes adversaires', unknown: 'Pas assez de recul', expected: 'attendu : {ref}',
    errors: '{errors} erreurs sur {moves} coups', see: 'Revoir des positions', against: 'contre', move: 'coup',
    families: 'Par famille de jeu', familyDetail: '{found} occasions bien jouées · {missed} manquées · {games} parties · {themes} motifs suivis', familyHelp: 'Ces compteurs regroupent uniquement les motifs actuellement détectés. Un coup peut compter dans plusieurs motifs ; une famille absente n’est pas encore mesurée.',
    uncertain: 'nom incertain', motifs: 'Détail des motifs détectés', motifsHelp: 'Indications : la détection ne voit pas tout et peut se tromper.',
    help: `Erreur sérieuse : au moins ${ERROR_DROP} points de chances de gain perdus. « Attendu » : le taux de tes adversaires dans la même situation, ramené à ton niveau.`,
    groups: { endgame: 'Finales', toFind: 'Quand le meilleur coup est…', position: 'Selon la position' } as Record<GroupKey, string>,
    keys: {
      pawnEnd: 'Finale de pions', rookEnd: 'Finale de tours', minorEnd: 'Finale de fous et cavaliers', queenEnd: 'Finale de dames',
      quiet: 'un coup silencieux', capture: 'une prise', check: 'un échec', inCheck: 'Quand tu es en échec', myPasser: 'Avec un pion avancé', theirPasser: 'Face à un pion avancé',
      ahead: 'En avantage', even: 'Position équilibrée', behind: 'En difficulté',
    } as Record<string, string>,
  },
  en: {
    title: 'By theme', recent: 'Latest 30', all: 'All analyzed', none: 'Analyze some games to fill this board.',
    base: 'Your average: {rate} of moves are serious errors ({moves} moves, {games} games).',
    leak: 'Your biggest leak: {name}. {rate} errors, against {ref} expected.',
    noLeak: 'No particular weakness stands out: in these situations nothing clearly sets you apart from your opponents.',
    weak: 'Weak point', strong: 'Strong point', normal: 'Like your opponents', unknown: 'Not enough data', expected: 'expected: {ref}',
    errors: '{errors} errors in {moves} moves', see: 'Review positions', against: 'vs', move: 'move',
    families: 'By skill family', familyDetail: '{found} opportunities played well · {missed} missed · {games} games · {themes} tracked motifs', familyHelp: 'These counts include only motifs currently detected. One move may count in multiple motifs; a missing family is not measured yet.',
    uncertain: 'label uncertain', motifs: 'Detected motif details', motifsHelp: 'Indications only: detection does not see everything and can be wrong.',
    help: `Serious error: at least ${ERROR_DROP} points of winning chances lost. “Expected”: your opponents’ rate in the same situation, scaled to your level.`,
    groups: { endgame: 'Endgames', toFind: 'When the best move is…', position: 'By position' } as Record<GroupKey, string>,
    keys: {
      pawnEnd: 'Pawn endgame', rookEnd: 'Rook endgame', minorEnd: 'Bishop and knight endgame', queenEnd: 'Queen endgame',
      quiet: 'a quiet move', capture: 'a capture', check: 'a check', inCheck: 'When you are in check', myPasser: 'With an advanced pawn', theirPasser: 'Facing an advanced pawn',
      ahead: 'Ahead', even: 'Balanced position', behind: 'In trouble',
    } as Record<string, string>,
  },
}

const COLORS = { weak: 'var(--bad)', strong: 'var(--good)', normal: 'var(--muted)', unknown: 'var(--muted)' }
const pct = (value: number, lang: string) => `${(Math.round(value * 1000) / 10).toLocaleString(lang)} %`
const fill = (text: string, values: Record<string, string | number>) =>
  Object.entries(values).reduce((out, [name, value]) => out.replace(`{${name}}`, String(value)), text)

export function ThemeBoard({ games }: { games: AnalyzedGame[] }) {
  const { s } = useSettings()
  const tx = TEXT[s.lang]
  const [recentOnly, setRecentOnly] = useState(false)
  const board = useMemo(() => buildThemeBoard(recentOnly
    ? games.slice().sort((a, b) => Date.parse(b.date) - Date.parse(a.date)).slice(0, 30)
    : games), [games, recentOnly])
  const leak = biggestLeak(board)
  const scale = Math.max(0.01, ...board.situations.filter((r) => r.verdict !== 'unknown').map((r) => r.rate))
  // « un coup silencieux » seul ne se comprend pas : on garde le titre du groupe.
  const fullName = (row: SituationRow) => row.group === 'toFind' ? `${tx.groups.toFind} ${tx.keys[row.key]}` : tx.keys[row.key]
  const link = (gameId: string, ply: number, label: string) => (
    <p key={`${gameId}-${ply}`} style={{ margin: '4px 0' }}>
      <Link to={`/parties/${encodeURIComponent(gameId)}?coup=${ply}`}>{label}</Link>
    </p>
  )

  return (
    <section className="card" style={{ padding: 20 }}>
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <h2 style={{ fontSize: 18, margin: 0 }}>{tx.title}</h2>
        <span className="seg" role="group">
          {[false, true].map((value) => (
            <button key={String(value)} aria-pressed={recentOnly === value} onClick={() => setRecentOnly(value)} style={{ padding: '6px 10px' }}>
              {value ? tx.recent : tx.all}
            </button>
          ))}
        </span>
      </div>
      {board.moves === 0 ? <p>{tx.none}</p> : (
        <>
          <p style={{ fontSize: 17 }}>
            <b>{leak ? fill(tx.leak, { name: fullName(leak).toLowerCase(), rate: pct(leak.rate, s.lang), ref: pct(leak.reference, s.lang) }) : tx.noLeak}</b>
          </p>
          <p className="muted" style={{ fontSize: 14 }}>{fill(tx.base, { rate: pct(board.errors / board.moves, s.lang), moves: board.moves, games: board.games })}</p>
          {(['endgame', 'toFind', 'position'] as GroupKey[]).map((group) => {
            const rows = board.situations.filter((row) => row.group === group)
            return rows.length > 0 && (
              <div key={group}>
                <h3 style={{ fontSize: 15, marginBottom: 4 }}>{tx.groups[group]}</h3>
                {rows.map((row) => (
                  <div key={row.key} style={{ borderTop: '1px solid var(--line)', padding: '8px 0', opacity: row.verdict === 'unknown' ? 0.55 : 1 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                      <b>{tx.keys[row.key]}</b>
                      <span className="mono">{pct(row.rate, s.lang)}</span>
                    </div>
                    <div aria-hidden="true" style={{ height: 6, borderRadius: 99, background: 'var(--raised)', margin: '5px 0' }}>
                      <div style={{ width: `${Math.min(100, (row.rate / scale) * 100)}%`, height: '100%', borderRadius: 99, background: COLORS[row.verdict] }} />
                    </div>
                    <div className="muted" style={{ fontSize: 13 }}>
                      <span style={{ color: COLORS[row.verdict] }}>{tx[row.verdict]}</span> · {fill(tx.errors, { errors: row.errors, moves: row.moves })} · {fill(tx.expected, { ref: pct(row.reference, s.lang) })}
                    </div>
                    {row.examples.length > 0 && (
                      <details>
                        <summary style={{ fontSize: 13, cursor: 'pointer' }}>{tx.see}</summary>
                        {row.examples.map((e) => link(e.gameId, e.ply, `${tx.against} ${e.opponent}, ${tx.move} ${Math.floor(e.ply / 2) + 1} (${localSan(s.lang, e.san)})`))}
                      </details>
                    )}
                  </div>
                ))}
              </div>
            )
          })}
          {board.families.length > 0 && (
            <div>
              <h3 style={{ fontSize: 15, marginBottom: 4 }}>{tx.families}</h3>
              {board.families.map((family) => {
                const definition = skillFamilies.find((item) => item.id === family.id)
                return (
                  <div key={family.id} style={{ borderTop: '1px solid var(--line)', padding: '8px 0' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                      <b>{definition?.label[s.lang] ?? family.id}</b>
                      <span className="mono">{family.found} / {family.opportunities}</span>
                    </div>
                    <div className="muted" style={{ fontSize: 13 }}>
                      {fill(tx.familyDetail, { found: family.found, missed: family.missed, games: family.gamesWithOpportunities, themes: family.themes.length })}
                    </div>
                  </div>
                )
              })}
              <p className="muted" style={{ fontSize: 13 }}>{tx.familyHelp}</p>
            </div>
          )}
          {board.motifs.length > 0 && (
            <div>
              <h3 style={{ fontSize: 15, marginBottom: 4 }}>{tx.motifs}</h3>
              {board.motifs.map((motif) => (
                <div key={motif.id} style={{ borderTop: '1px solid var(--line)', padding: '8px 0' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                    <b>{getSkillTheme(motif.id)?.label[s.lang] ?? motif.id}{UNCERTAIN_THEMES.has(motif.id) && <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}> · {tx.uncertain}</span>}</b>
                    <span className="mono">{motif.found} / {motif.found + motif.missed}</span>
                  </div>
                  {motif.examples.length > 0 && (
                    <details>
                      <summary style={{ fontSize: 13, cursor: 'pointer' }}>{tx.see}</summary>
                      {motif.examples.map((e) => link(e.gameId, e.ply, `${tx.against} ${e.opponent}, ${tx.move} ${Math.floor(e.ply / 2) + 1}`))}
                    </details>
                  )}
                </div>
              ))}
              <p className="muted" style={{ fontSize: 13 }}>{tx.motifsHelp}</p>
            </div>
          )}
          <p className="muted" style={{ fontSize: 13 }}>{tx.help}</p>
        </>
      )}
    </section>
  )
}
