import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { Link } from 'react-router-dom'
import { useSettings } from '../SettingsProvider'
import { fetchHistory, type ChessComGame } from '../chess/chesscom'
import { getBackgroundState, pauseBackground, pendingGames, startBackground, startRefine, subscribeBackground, unrefinedCount } from '../analysis/backgroundAnalysis'
import { buildFindings, type Finding } from '../analysis/findings'
import { computeTimeStats } from '../analysis/timeStats'
import { computeDeepStats, type KeyGame } from '../analysis/deepStats'
import { loadGames } from '../data/games'
import { ThemeBoard } from '../components/ThemeBoard'
import { SMALL_SAMPLE, computeInstantStats, toFact, type GameFact, type Outcome, type Row } from '../analysis/instantStats'

const TEXT = {
  fr: {
    title: 'Mes stats', sub: 'Sur tout ton historique Chess.com.',
    noPseudo: 'Indique d’abord ton pseudo Chess.com.', import: 'Aller à l’import',
    loading: 'Récupération : mois {n} sur {total}…', error: 'Impossible de récupérer l’historique. Vérifie ton pseudo et ta connexion.', retry: 'Réessayer',
    missing: 'Résultats incomplets, mois non téléchargés :', empty: 'Aucune partie pour ce filtre.',
    all: 'Toutes', rated: 'Classées seulement', games: 'parties', score: 'Score', expected: 'Attendu', record: 'V / N / D',
    small: `Les lignes grisées comptent moins de ${SMALL_SAMPLE} parties : à ne pas surinterpréter.`,
    expectedHelp: '« Attendu » est le score prévu par les classements. Au-dessus, tu fais mieux que prévu.',
    color: 'Couleur', openingWhite: 'Ouvertures avec les Blancs', openingBlack: 'Ouvertures avec les Noirs',
    opponent: 'Classement adverse (écart de plus de 100 points)', hour: 'Heure de fin de partie', weekday: 'Jour', previous: 'Partie précédente (moins d’une heure avant)',
    summary: 'Ce qu’il faut retenir', nothing: 'Aucun écart assez net pour être affirmé avec ces parties.',
    summaryHelp: 'Seuls les écarts nets sur au moins 30 parties sont affichés. Ils comparent tes résultats entre eux, pas avec d’autres joueurs.',
    weak: 'À travailler', strong: 'Point fort', over: 'sur {n} parties : {score} de score, contre {ref} attendu au vu du reste de tes parties.',
    flag: 'Tu perds au temps {a} de tes {b} défaites.', conversion: 'Tu n’as gagné que {a} de tes {b} parties analysées où tu étais gagnant.',
    pressure: 'Avec moins de 10 % de ton temps, {a} de tes coups sont des erreurs graves, contre {b} quand tu réfléchis ({n} coups).', train: 'M’entraîner',
    analyse: 'Analyser mes parties', left: '{n} parties de ce filtre ne sont pas encore analysées.', allDone: 'Toutes les parties de ce filtre sont analysées.',
    refining: 'Vérification des coups douteux : {a} parties sur {b}. Les verdicts et les stats se précisent au fur et à mesure.', toRefine: '{n} parties restent à vérifier : sans ça, des erreurs sont sous-estimées et la comparaison avec tes adversaires est impossible.', refine: 'Affiner les analyses', last: 'Les {n} dernières', everything: 'Tout ({n})', pause: 'Mettre en pause', running: 'Analyse en cours : {a} sur {b}. Tu peux changer de page, mais garde Tempo ouvert.',
    paused: 'En pause après {a} sur {b}.', finished: 'Analyse terminée : {a} parties traitées.', failures: '{n} en échec.', stopped: 'Analyse arrêtée : le moteur ou le stockage a refusé.',
    deep: 'Avec Stockfish', deepNone: 'Aucune partie de ce filtre n’est analysée.', deepGames: 'parties analysées sur', accuracy: 'Précision moyenne',
    converted: 'Avantages convertis', saved: 'Positions perdantes sauvées', wasted: 'Avantages gâchés à revoir', rescued: 'Sauvetages', against: 'contre',
    deepHelp: 'Gagnante : au moins 80 % de chances de gain selon Stockfish, sur deux positions de suite.',
    endings: 'Comment finissent tes parties', clock: 'Temps restant au 20e coup', win: 'Victoires', draw: 'Nulles', loss: 'Défaites',
    evidence: 'Parties sources', analysedGame: 'Analyse Tempo', openGame: 'Ouvrir sur Chess.com', noEvidence: 'Aucune partie source pour cette catégorie.',
  },
  en: {
    title: 'My stats', sub: 'Your whole Chess.com history.',
    noPseudo: 'Enter your Chess.com username first.', import: 'Go to import',
    loading: 'Fetching: month {n} of {total}…', error: 'Could not fetch your history. Check your username and connection.', retry: 'Retry',
    missing: 'Incomplete results, months not downloaded:', empty: 'No game matches this filter.',
    all: 'All', rated: 'Rated only', games: 'games', score: 'Score', expected: 'Expected', record: 'W / D / L',
    small: `Greyed rows have fewer than ${SMALL_SAMPLE} games: do not read too much into them.`,
    expectedHelp: '“Expected” is the score the ratings predict. Above it, you are doing better than predicted.',
    color: 'Colour', openingWhite: 'Openings as White', openingBlack: 'Openings as Black',
    opponent: 'Opponent rating (gap over 100 points)', hour: 'Time the game ended', weekday: 'Day', previous: 'Previous game (under an hour before)',
    summary: 'What to take away', nothing: 'No gap is clear enough to state from these games.',
    summaryHelp: 'Only clear gaps over at least 30 games are shown. They compare your own results, not other players.',
    weak: 'To work on', strong: 'Strength', over: 'over {n} games: {score} score, against {ref} expected from the rest of your games.',
    flag: 'You lost {a} of your {b} losses on time.', conversion: 'You won only {a} of the {b} analyzed games where you were winning.',
    pressure: 'With less than 10% of your time, {a} of your moves are serious errors, against {b} when you think ({n} moves).', train: 'Train',
    analyse: 'Analyze my games', left: '{n} games in this filter are not analyzed yet.', allDone: 'Every game in this filter is analyzed.',
    refining: 'Double-checking doubtful moves: {a} of {b} games. Verdicts and stats get more precise as it goes.', toRefine: '{n} games still need checking: until then some errors are underrated and they cannot be compared with your opponents.', refine: 'Refine analyses', last: 'Latest {n}', everything: 'All ({n})', pause: 'Pause', running: 'Analyzing: {a} of {b}. You can change page, but keep Tempo open.',
    paused: 'Paused after {a} of {b}.', finished: 'Analysis done: {a} games processed.', failures: '{n} failed.', stopped: 'Analysis stopped: the engine or storage refused.',
    deep: 'With Stockfish', deepNone: 'No game matching this filter has been analyzed.', deepGames: 'games analyzed out of', accuracy: 'Average accuracy',
    converted: 'Advantages converted', saved: 'Lost positions saved', wasted: 'Wasted advantages to review', rescued: 'Rescues', against: 'vs',
    deepHelp: 'Winning: at least 80% winning chances according to Stockfish, on two positions in a row.',
    endings: 'How your games end', clock: 'Time left at move 20', win: 'Wins', draw: 'Draws', loss: 'Losses',
    evidence: 'Source games', analysedGame: 'Tempo analysis', openGame: 'Open on Chess.com', noEvidence: 'No source games for this category.',
  },
}

const LABELS: Record<string, [string, string]> = {
  white: ['Blancs', 'White'], black: ['Noirs', 'Black'],
  weaker: ['Plus faible', 'Weaker'], even: ['Même niveau', 'Similar'], stronger: ['Plus fort', 'Stronger'],
  'hour-0': ['0 h – 6 h', '00:00 – 06:00'], 'hour-1': ['6 h – 12 h', '06:00 – 12:00'], 'hour-2': ['12 h – 18 h', '12:00 – 18:00'], 'hour-3': ['18 h – 0 h', '18:00 – 24:00'],
  'day-1': ['Lundi', 'Monday'], 'day-2': ['Mardi', 'Tuesday'], 'day-3': ['Mercredi', 'Wednesday'], 'day-4': ['Jeudi', 'Thursday'], 'day-5': ['Vendredi', 'Friday'], 'day-6': ['Samedi', 'Saturday'], 'day-0': ['Dimanche', 'Sunday'],
  start: ['Début de session', 'Start of session'], win: ['Après une victoire', 'After a win'], draw: ['Après une nulle', 'After a draw'], loss: ['Après une défaite', 'After a loss'],
  checkmated: ['Mat', 'Checkmate'], resigned: ['Abandon', 'Resignation'], timeout: ['Au temps', 'On time'], abandoned: ['Partie quittée', 'Game abandoned'],
  stalemate: ['Pat', 'Stalemate'], repetition: ['Répétition', 'Repetition'], insufficient: ['Matériel insuffisant', 'Insufficient material'], agreed: ['Accord', 'Agreement'], '50move': ['Règle des 50 coups', '50-move rule'], timevsinsufficient: ['Temps contre matériel insuffisant', 'Timeout vs insufficient material'],
}

const CADENCES = ['all', 'rapid', 'blitz', 'bullet', 'daily'] as const
const CADENCE_LABELS: Record<string, [string, string]> = { rapid: ['Rapide', 'Rapid'], blitz: ['Blitz', 'Blitz'], bullet: ['Bullet', 'Bullet'], daily: ['Différé', 'Daily'] }

const pct = (value: number | null) => (value === null ? '—' : `${Math.round(value * 100)} %`)

export function Stats() {
  const { s } = useSettings()
  const tx = TEXT[s.lang]
  const label = (key: string) => LABELS[key]?.[s.lang === 'fr' ? 0 : 1] ?? key
  const [facts, setFacts] = useState<GameFact[] | null>(null)
  const [games, setGames] = useState<ChessComGame[]>([])
  const queue = useSyncExternalStore(subscribeBackground, getBackgroundState)
  const [missing, setMissing] = useState<string[]>([])
  const [progress, setProgress] = useState({ done: 0, total: 0 })
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [cadence, setCadence] = useState<(typeof CADENCES)[number]>('all')
  const [ratedOnly, setRatedOnly] = useState(false)
  const [selectedEvidence, setSelectedEvidence] = useState<{ segment: string; key: string } | null>(null)

  useEffect(() => {
    if (!s.pseudo) return
    let cancelled = false
    setFacts(null)
    setFailed(false)
    fetchHistory(s.pseudo, { onProgress: (done, total) => { if (!cancelled) setProgress({ done, total }) } })
      .then((history) => {
        if (cancelled) return
        setMissing(history.missing)
        setGames(history.games)
        setFacts(history.games.flatMap((game) => toFact(game, s.pseudo) ?? []))
      })
      .catch(() => { if (!cancelled) setFailed(true) })
    return () => { cancelled = true }
  }, [s.pseudo, attempt])

  const include = useCallback((fact: GameFact) =>
    (cadence === 'all' || fact.timeClass === cadence) && (!ratedOnly || fact.rated), [cadence, ratedOnly])
  const stats = useMemo(() => facts && computeInstantStats(facts, include), [facts, include])
  const filtered = useMemo(() => new Set(facts?.filter(include).map((fact) => fact.url)), [facts, include])
  // Seulement les parties analysées présentes dans l'historique filtré : même pseudo, mêmes filtres.
  // Recalculé après chaque partie terminée par l'analyse en arrière-plan.
  const analysed = useMemo(() => {
    const list = loadGames().filter((game) => filtered.has(game.id))
    return { list, deep: computeDeepStats(list), time: computeTimeStats(list) }
  }, [filtered, queue.done])
  const deep = facts ? analysed.deep : null
  const refining = queue.status === 'running' && queue.phase === 'refine'
  const unrefined = unrefinedCount()
  const pending = useMemo(() => pendingGames(games.filter((game) => filtered.has(game.url))), [games, filtered, queue.done])
  const findings = useMemo(() => (stats ? buildFindings(stats, analysed.deep, analysed.time) : []), [stats, analysed])

  const fill = (text: string, values: Record<string, string | number>) =>
    Object.entries(values).reduce((out, [name, value]) => out.replace(`{${name}}`, String(value)), text)
  const describe = (finding: Finding) => {
    if (finding.kind === 'flag') return fill(tx.flag, { a: finding.timeouts, b: finding.losses })
    if (finding.kind === 'conversion') return fill(tx.conversion, { a: finding.converted, b: finding.winning })
    if (finding.kind === 'pressure') return fill(tx.pressure, { a: pct(finding.rate), b: pct(finding.reference), n: finding.moves })
    const titles: Record<string, string> = { openingWhite: tx.openingWhite, openingBlack: tx.openingBlack }
    const prefix = finding.segment === 'hour' ? 'hour-' : finding.segment === 'weekday' ? 'day-' : ''
    const name = [titles[finding.segment], label(prefix + finding.key)].filter(Boolean).join(' · ')
    return `${name}, ${fill(tx.over, { n: finding.games, score: pct(finding.score), ref: pct(finding.reference) })}`
  }

  const keyGames = (title: string, games: KeyGame[]) => games.length > 0 && (
    <>
      <h3 style={{ fontSize: 15, marginBottom: 4 }}>{title}</h3>
      {games.slice(0, 5).map((game) => (
        <p key={game.id} style={{ margin: '6px 0' }}>
          <Link to={`/parties/${encodeURIComponent(game.id)}?coup=${game.ply}`}>
            {new Date(game.date).toLocaleDateString(s.lang === 'fr' ? 'fr-FR' : 'en-GB')} {tx.against} {game.opponent}
          </Link>
        </p>
      ))}
    </>
  )
  const evidenceGames = (segment: string, key: string) => {
    const ordered = (facts ?? []).filter(include)
    const previous = new Map<string, string>()
    const live = (facts ?? []).filter((fact) => fact.timeClass !== 'daily').slice().sort((a, b) => a.endTime - b.endTime)
    live.forEach((fact, index) => {
      const before = live[index - 1]
      previous.set(fact.url, before && fact.endTime - before.endTime <= 3600 ? before.outcome : 'start')
    })
    return ordered.filter((fact) => {
      if (segment === 'color') return fact.color === key
      if (segment === 'opponent') {
        if (!fact.myRating || !fact.oppRating) return false
        const gap = fact.oppRating - fact.myRating
        return (gap > 100 ? 'stronger' : gap < -100 ? 'weaker' : 'even') === key
      }
      if (segment === 'openingWhite' || segment === 'openingBlack') return fact.color === (segment === 'openingWhite' ? 'white' : 'black') && fact.opening === key
      if (segment === 'previous') return previous.get(fact.url) === key
      if (segment === 'hour') return String(Math.floor(new Date(fact.endTime * 1000).getHours() / 6)) === key
      if (segment === 'weekday') return String(new Date(fact.endTime * 1000).getDay()) === key
      return false
    }).sort((a, b) => b.endTime - a.endTime)
  }

  const share = (part: number, whole: number) => (whole ? `${pct(part / whole)} (${part} / ${whole})` : '—')

  const table = (title: string, rows: Row[], segment: string, prefix = '') => rows.length > 0 && (
    <section className="card" style={{ padding: 20, overflowX: 'auto' }}>
      <h2 style={{ fontSize: 18, marginTop: 0 }}>{title}</h2>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
        <thead>
          <tr className="muted">
            {['', tx.games, tx.record, tx.score, tx.expected].map((head, i) => (
              <th key={i} className={i === 2 ? 'stats-record' : undefined} style={{ textAlign: i ? 'right' : 'left', fontWeight: 500, padding: '4px 0 4px 8px' }}>{head}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((item) => (
            <tr key={item.key} style={{ borderTop: '1px solid var(--line)', opacity: item.games < SMALL_SAMPLE ? 0.55 : 1 }}>
              <th style={{ textAlign: 'left', padding: '8px 0' }}>
                <button className="btn ghost" style={{ padding: '3px 6px', minHeight: 0 }} aria-pressed={selectedEvidence?.segment === segment && selectedEvidence.key === item.key.replace(prefix, '')}
                  onClick={() => setSelectedEvidence((current) => current?.segment === segment && current.key === item.key.replace(prefix, '') ? null : { segment, key: item.key.replace(prefix, '') })}>
                  {label(item.key)}
                </button>
              </th>
              {[item.games, `${item.wins} / ${item.draws} / ${item.losses}`, pct(item.score), pct(item.expected)].map((cell, i) => (
                <td key={i} className={i === 1 ? 'mono stats-record' : 'mono'} style={{ textAlign: 'right', paddingLeft: 8, whiteSpace: 'nowrap' }}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {selectedEvidence?.segment === segment && (
        <div style={{ borderTop: '1px solid var(--line)', marginTop: 12, paddingTop: 12 }}>
          <h3 style={{ fontSize: 15, margin: '0 0 8px' }}>{tx.evidence} · {label(prefix + selectedEvidence.key)}</h3>
          {evidenceGames(segment, selectedEvidence.key).length === 0 ? <p className="muted">{tx.noEvidence}</p> : evidenceGames(segment, selectedEvidence.key).map((fact) => {
            const game = games.find((item) => item.url === fact.url)
            const opponent = game ? (fact.color === 'white' ? game.black.username : game.white.username) : ''
            const analyzedGame = analysed.list.find((item) => item.id === fact.url)
            const content = <>{new Date(fact.endTime * 1000).toLocaleDateString(s.lang === 'fr' ? 'fr-FR' : 'en-GB')} {tx.against} {opponent || '—'} · {label(fact.outcome)}</>
            return <p key={fact.url} style={{ margin: '6px 0' }}>
              {analyzedGame
                ? <Link to={`/parties/${encodeURIComponent(fact.url)}`}>{content} · {tx.analysedGame}</Link>
                : <a href={fact.url} target="_blank" rel="noreferrer">{content} · {tx.openGame}</a>}
            </p>
          })}
        </div>
      )}
    </section>
  )
  const prefixed = (rows: Row[], prefix: string) => rows.map((item) => ({ ...item, key: prefix + item.key }))
  const outcomes: Outcome[] = ['win', 'draw', 'loss']

  return (
    <main className="page stats-page" style={{ maxWidth: 1120 }}>
      <header style={{ marginBottom: 26 }}>
        <p className="muted" style={{ margin: '0 0 7px', fontSize: 12, fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase' }}>TEMPO · PERFORMANCE</p>
        <h1 style={{ fontSize: 'clamp(30px, 5vw, 42px)', lineHeight: 1.08, margin: '0 0 9px', letterSpacing: '-0.035em' }}>{tx.title}</h1>
        <p className="muted" style={{ margin: 0, maxWidth: 620 }}>{tx.sub}</p>
      </header>

      {!s.pseudo && <p>{tx.noPseudo} <Link to="/import">{tx.import}</Link></p>}
      {s.pseudo && !facts && !failed && <p role="status">{tx.loading.replace('{n}', String(progress.done)).replace('{total}', String(progress.total || '…'))}</p>}
      {failed && <p role="alert">{tx.error} <button className="btn ghost" onClick={() => setAttempt((n) => n + 1)}>{tx.retry}</button></p>}
      {missing.length > 0 && <p role="alert" style={{ color: 'var(--bad)' }}>{tx.missing} {missing.join(', ')}</p>}

      {stats && (
        <>
          <div className="row" style={{ gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
            <span className="seg" role="group">
              {CADENCES.map((key) => (
                <button key={key} aria-pressed={cadence === key} onClick={() => setCadence(key)} style={{ padding: '10px 12px' }}>
                  {key === 'all' ? tx.all : CADENCE_LABELS[key][s.lang === 'fr' ? 0 : 1]}
                </button>
              ))}
            </span>
            <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <input type="checkbox" checked={ratedOnly} onChange={(event) => setRatedOnly(event.target.checked)} />
              {tx.rated}
            </label>
          </div>
          {stats.total.games === 0 ? <p>{tx.empty}</p> : (
            <>
              <section aria-label={tx.title} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12, margin: '22px 0 14px' }}>
                {[
                  { label: tx.games, value: stats.total.games.toLocaleString(s.lang === 'fr' ? 'fr-FR' : 'en-GB'), note: s.lang === 'fr' ? 'Dans la sélection' : 'In this selection' },
                  { label: tx.score, value: pct(stats.total.score), note: s.lang === 'fr' ? 'Résultat réel' : 'Actual result' },
                  { label: tx.expected, value: pct(stats.total.expected), note: s.lang === 'fr' ? 'Selon les classements' : 'Based on ratings' },
                ].map((metric) => (
                  <div key={metric.label} className="card" style={{ padding: '17px 19px', minWidth: 0, border: '1px solid var(--line)', background: 'var(--surface)' }}>
                    <p className="muted" style={{ margin: '0 0 10px', fontSize: 12, fontWeight: 600, letterSpacing: '0.035em' }}>{metric.label}</p>
                    <p className="mono" style={{ margin: 0, fontSize: 27, lineHeight: 1.1, fontWeight: 750, letterSpacing: '-0.04em' }}>{metric.value}</p>
                    <p className="muted" style={{ margin: '8px 0 0', fontSize: 12 }}>{metric.note}</p>
                  </div>
                ))}
              </section>
              <p className="muted" style={{ fontSize: 13, lineHeight: 1.55, margin: '0 0 20px' }}>{tx.expectedHelp} {tx.small}</p>
              <section className="card" style={{ padding: 20 }}>
                <h2 style={{ fontSize: 18, marginTop: 0 }}>{tx.summary}</h2>
                {findings.length === 0 && <p>{tx.nothing}</p>}
                {findings.map((finding, i) => (
                  <p key={i}>
                    <b style={{ color: finding.kind === 'segment' && finding.tone === 'strong' ? 'var(--good)' : 'var(--warn)' }}>
                      {finding.kind === 'segment' && finding.tone === 'strong' ? tx.strong : tx.weak}
                    </b>{' — '}{describe(finding)}
                    {(finding.kind === 'conversion' || finding.kind === 'pressure') && <> <Link to="/exercices">{tx.train}</Link></>}
                  </p>
                ))}
                <p className="muted" style={{ fontSize: 13 }}>{tx.summaryHelp}</p>
              </section>
              <section className="card" style={{ padding: 20 }}>
                <h2 style={{ fontSize: 18, marginTop: 0 }}>{tx.analyse}</h2>
                <p role="status">
                  {queue.status === 'running' ? fill(refining ? tx.refining : tx.running, { a: queue.done, b: queue.total })
                    : pending.length > 0 ? fill(tx.left, { n: pending.length }) : tx.allDone}
                  {queue.status !== 'running' && unrefined > 0 && ` ${fill(tx.toRefine, { n: unrefined })}`}
                  {queue.status === 'paused' && queue.phase === 'analyze' && ` ${fill(tx.paused, { a: queue.done, b: queue.total })}`}
                  {queue.status === 'done' && queue.phase === 'analyze' && ` ${fill(tx.finished, { a: queue.done })}`}
                  {queue.status === 'error' && ` ${tx.stopped}`}
                  {queue.failed > 0 && ` ${fill(tx.failures, { n: queue.failed })}`}
                </p>
                <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
                  {queue.status !== 'running' && unrefined > 0 && (
                    <button className="btn ghost" onClick={() => { void startRefine({ resume: true }) }}>{tx.refine}</button>
                  )}
                  {queue.status === 'running' && <button className="btn ghost" onClick={pauseBackground}>{tx.pause}</button>}
                  {(queue.status !== 'running' || refining) && [...new Set([50, 200, pending.length].map((n) => Math.min(n, pending.length)))].filter((n) => n > 0).map((n) => (
                      <button key={n} className="btn ghost" onClick={() => { void startBackground(pending.slice(0, n), s.pseudo) }}>
                        {fill(n === pending.length ? tx.everything : tx.last, { n })}
                      </button>
                    ))}
                </div>
              </section>
              <ThemeBoard games={analysed.list} />
              {deep && (
                <section className="card" style={{ padding: 20 }}>
                  <h2 style={{ fontSize: 18, marginTop: 0 }}>{tx.deep}</h2>
                  {deep.games === 0 ? <p>{tx.deepNone} <Link to="/import">{tx.import}</Link></p> : (
                    <>
                      <p className="muted" style={{ fontSize: 14 }}><span className="mono">{deep.games}</span> {tx.deepGames} <span className="mono">{stats.total.games}</span></p>
                      <p>{tx.accuracy} : <b className="mono">{deep.accuracy ?? '—'}</b></p>
                      <p>{tx.converted} : <b className="mono">{share(deep.converted, deep.winning)}</b></p>
                      <p>{tx.saved} : <b className="mono">{share(deep.saved, deep.losing)}</b></p>
                      {keyGames(tx.wasted, deep.wasted)}
                      {keyGames(tx.rescued, deep.rescued)}
                      <p className="muted" style={{ fontSize: 13 }}>{tx.deepHelp}</p>
                    </>
                  )}
                </section>
              )}
              {table(tx.color, stats.color, 'color')}
              {table(tx.opponent, stats.opponent, 'opponent')}
              {table(tx.openingWhite, stats.openings.white, 'openingWhite')}
              {table(tx.openingBlack, stats.openings.black, 'openingBlack')}
              <section className="card" style={{ padding: 20 }}>
                <h2 style={{ fontSize: 18, marginTop: 0 }}>{tx.endings}</h2>
                {outcomes.filter((outcome) => stats.endings[outcome].length > 0).map((outcome) => (
                  <p key={outcome}><b>{tx[outcome]}</b> : {stats.endings[outcome].map((item) => `${label(item.key)} ${item.games}`).join(' · ')}</p>
                ))}
              </section>
              <section className="card" style={{ padding: 20 }}>
                <h2 style={{ fontSize: 18, marginTop: 0 }}>{tx.clock}</h2>
                {outcomes.map((outcome) => (
                  <p key={outcome}><b>{tx[outcome]}</b> : <span className="mono">{pct(stats.clock[outcome].share)}</span> <span className="muted">({stats.clock[outcome].games} {tx.games})</span></p>
                ))}
              </section>
              {table(tx.previous, stats.previous, 'previous')}
              {table(tx.hour, prefixed(stats.hour, 'hour-'), 'hour', 'hour-')}
              {table(tx.weekday, prefixed(stats.weekday, 'day-'), 'weekday', 'day-')}
            </>
          )}
        </>
      )}
    </main>
  )
}
