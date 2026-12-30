import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Chess } from 'chess.js'
import { useSettings } from '../SettingsProvider'
import { loadGames, type MoveRecord } from '../data/games'
import { Board, type Arrow } from '../components/Board'
import { liveEvalBatch } from '../engine/shared'
import { winPercent } from '../analysis/metrics'
import { detectDoubleCheckAfterMove, detectForkAfterMove, detectNewlyHangingPiecesAfterMove } from '../analysis/tacticalThemes'
import { detectSkillDiagnostics } from '../analysis/skillDiagnostics'
import { buildTrainingRecommendations } from '../analysis/trainingRecommendations'
import { buildPlayerProfile } from '../analysis/playerProfile'
import { rankTrainingThemes, trainingDomainForExercise } from '../analysis/trainingPlan'
import { buildTrainingFollowUp } from '../analysis/trainingFollowUp'
import { isQuietWinningMove } from '../analysis/corpusLab'
import { buildFsrsReviewQueue, exerciseReviewId, sortExercisesByDueReview } from '../analysis/spacedReview'
import { buildRepertoire } from '../analysis/repertoire'
import { buildWeeklyPlan } from '../analysis/weeklyPlan'
import { loadTrainingAttempts, recordTrainingAttempt, summarizeTrainingProgress } from '../data/trainingProgress'
import { takePendingExercise } from '../data/pendingExercise'
import { ThreatTraining } from './ThreatTraining'
import type { MsgKey } from '../i18n'

interface Exercise {
  fen: string
  best: string
  bestUci: string
  played: string
  playedUci: string
  opponent: string
  category: 'blunder' | 'mistake' | 'inaccuracy' | 'fork' | 'double-check' | 'hanging-piece' | 'conversion' | 'recovery' | 'endgame' | 'calm-position' | 'quiet-win' | 'opening'
  loss: number
  acceptedUcis?: string[]
  /** Original game and half-move, used to reopen the source position. */
  sourceGameId?: string
  sourcePly?: number
}

function hasValidTrainingLine(move: MoveRecord): boolean {
  if (!move.fen || !move.bestUci || !move.bestPv || move.bestPv.length < 2 || move.bestPv[0] !== move.bestUci) return false
  try {
    const position = new Chess(move.fen)
    for (const uci of move.bestPv) {
      if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) return false
      if (!position.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })) return false
    }
    return true
  } catch {
    return false
  }
}

function formatOverdue(overdueMs: number, t: (key: MsgKey) => string): string {
  if (overdueMs >= 24 * 60 * 60 * 1000) {
    return t('x.reviewOverdueDays').replace('{n}', String(Math.floor(overdueMs / (24 * 60 * 60 * 1000))))
  }
  return t('x.reviewOverdueHours').replace('{n}', String(Math.max(1, Math.floor(overdueMs / (60 * 60 * 1000)))))
}

function build(): Exercise[] {
  const out: Exercise[] = []
  const games = loadGames()
  for (const g of games) {
    for (const e of g.errors) {
      if (!e.fen || !e.bestSan || !e.bestUci || !e.playedUci || e.category === 'inaccuracy') continue
      out.push({
        fen: e.fen, best: e.bestSan, bestUci: e.bestUci, played: e.san, playedUci: e.playedUci,
        opponent: g.opponent,
        sourceGameId: g.id,
        sourcePly: e.ply,
        category: e.category,
        loss: e.lossCp,
      })
    }
  }
  // Ajouter des exercices issus des occasions de fourchette manquées.
  // On réutilise la position et le meilleur coup calculé par Stockfish.
  for (const g of games) {
    for (const move of g.moves ?? []) {
      if (!move.fen || !move.bestUci) continue
      const playerBefore = g.color === 'white' ? move.beforeCp : -move.beforeCp
      const playerAfter = g.color === 'white' ? move.afterCp : -move.afterCp
      const realLoss = Math.max(0, playerBefore - playerAfter)
      const bestFork = detectForkAfterMove(move.fen, move.bestUci)
      if (!bestFork) continue
      let playedUci = move.playedUci
      if (!playedUci) {
        try {
          const played = new Chess(move.fen).move(move.san)
          if (played) playedUci = played.from + played.to + (played.promotion ?? '')
        } catch {
          // Les anciennes parties peuvent contenir une notation incomplète.
        }
      }
      if (!playedUci || detectForkAfterMove(move.fen, playedUci)) continue
      try {
        const solution = new Chess(move.fen).move({
          from: move.bestUci.slice(0, 2),
          to: move.bestUci.slice(2, 4),
          promotion: move.bestUci[4],
        })
        if (!solution) continue
        out.push({
          fen: move.fen,
          best: solution.san,
          bestUci: move.bestUci,
          played: move.san,
          playedUci,
          opponent: g.opponent,
        sourceGameId: g.id,
        sourcePly: move.ply,
          category: 'fork',
          loss: realLoss,
        })
      } catch {
        // Une position ou un coup ancien invalide ne doit pas bloquer les autres exercices.
      }
    }
  }
  // Les échecs doubles constituent un motif tactique distinct et vérifiable :
  // le coup est légal et chess.js confirme que le roi adverse est en échec.
  for (const g of games) {
    for (const move of g.moves ?? []) {
      if (!move.fen || !move.bestUci) continue
      const playerBefore = g.color === 'white' ? move.beforeCp : -move.beforeCp
      const playerAfter = g.color === 'white' ? move.afterCp : -move.afterCp
      const realLoss = Math.max(0, playerBefore - playerAfter)
      const bestDoubleCheck = detectDoubleCheckAfterMove(move.fen, move.bestUci)
      if (!bestDoubleCheck) continue
      let playedUci = move.playedUci
      if (!playedUci) {
        try {
          const played = new Chess(move.fen).move(move.san)
          if (played) playedUci = played.from + played.to + (played.promotion ?? '')
        } catch {
          // Ignorer les anciennes notations qui ne peuvent pas être rejouées.
        }
      }
      if (!playedUci || detectDoubleCheckAfterMove(move.fen, playedUci)) continue
      try {
        const solution = new Chess(move.fen).move({
          from: move.bestUci.slice(0, 2),
          to: move.bestUci.slice(2, 4),
          promotion: move.bestUci[4],
        })
        if (!solution) continue
        out.push({
          fen: move.fen,
          best: solution.san,
          bestUci: move.bestUci,
          played: move.san,
          playedUci,
          opponent: g.opponent,
        sourceGameId: g.id,
        sourcePly: move.ply,
          category: 'double-check',
          loss: realLoss,
        })
      } catch {
        // Une position invalide ne doit pas interrompre la création des autres exercices.
      }
    }
  }

  // Repérer les coups joués qui laissent une pièce nouvellement attaquée
  // sans défense, alors que le meilleur coup Stockfish évite cette exposition.
  for (const g of games) {
    for (const move of g.moves ?? []) {
      if (!move.fen || !move.bestUci || !move.playedUci) continue
      const playedExposure = detectNewlyHangingPiecesAfterMove(move.fen, move.playedUci)
      if (!playedExposure) continue
      if (detectNewlyHangingPiecesAfterMove(move.fen, move.bestUci)) continue
      const playerBefore = g.color === 'white' ? move.beforeCp : -move.beforeCp
      const playerAfter = g.color === 'white' ? move.afterCp : -move.afterCp
      const realLoss = Math.max(0, playerBefore - playerAfter)
      try {
        const solution = new Chess(move.fen).move({
          from: move.bestUci.slice(0, 2),
          to: move.bestUci.slice(2, 4),
          promotion: move.bestUci[4],
        })
        if (!solution) continue
        out.push({
          fen: move.fen,
          best: solution.san,
          bestUci: move.bestUci,
          played: move.san,
          playedUci: move.playedUci,
          opponent: g.opponent,
        sourceGameId: g.id,
        sourcePly: move.ply,
          category: 'hanging-piece',
          loss: realLoss,
        })
      } catch {
        // Ignorer les positions historiques qui ne peuvent pas être rejouées.
      }
    }
  }

  // Finales : proposer aussi les occasions manquées en finale, même si elles
  // n'ont pas franchi le seuil global d'une erreur blunder/mistake.
  for (const g of games) {
    for (const move of g.moves ?? []) {
      if (!move.fen || !move.bestUci || trainingDomainForExercise('blunder', move.fen) !== 'endgame') continue
      const playerBefore = g.color === 'white' ? move.beforeCp : -move.beforeCp
      const playerAfter = g.color === 'white' ? move.afterCp : -move.afterCp
      const realLoss = Math.max(0, winPercent(playerBefore) - winPercent(playerAfter))
      if (realLoss < 5) continue
      let playedUci = move.playedUci
      try {
        const position = new Chess(move.fen)
        const solution = position.move({
          from: move.bestUci.slice(0, 2),
          to: move.bestUci.slice(2, 4),
          promotion: move.bestUci[4],
        })
        if (!solution) continue
        if (!playedUci) {
          const played = new Chess(move.fen).move(move.san)
          if (played) playedUci = played.from + played.to + (played.promotion ?? '')
        }
        if (!playedUci || playedUci === move.bestUci) continue
        out.push({
          fen: move.fen,
          best: solution.san,
          bestUci: move.bestUci,
          played: move.san,
          playedUci,
          opponent: g.opponent,
        sourceGameId: g.id,
        sourcePly: move.ply,
          category: 'endgame',
          loss: realLoss,
        })
      } catch {
        // Une position ancienne ou une notation invalide est ignorée.
      }
    }
  }

  // Conversion : un avantage net est en train de s'éroder. La PV Stockfish
  // doit commencer par le coup annoncé et être entièrement légale.
  for (const g of games) {
    for (const move of g.moves ?? []) {
      if (!move.fen || !hasValidTrainingLine(move)) continue
      const before = g.color === 'white' ? move.beforeCp : -move.beforeCp
      const after = g.color === 'white' ? move.afterCp : -move.afterCp
      if (winPercent(before) < 80 || winPercent(before) - winPercent(after) < 5) continue
      try {
        const solution = new Chess(move.fen).move({ from: move.bestUci!.slice(0, 2), to: move.bestUci!.slice(2, 4), promotion: move.bestUci![4] })
        const played = new Chess(move.fen).move(move.san)
        if (!solution || !played) continue
        const playedUci = played.from + played.to + (played.promotion ?? '')
        if (playedUci === move.bestUci) continue
        out.push({ fen: move.fen, best: solution.san, bestUci: move.bestUci!, played: move.san, playedUci, opponent: g.opponent,
        sourceGameId: g.id,
        sourcePly: move.ply, category: 'conversion', loss: Math.max(0, before - after) })
      } catch {
        // Ignorer les positions historiques incohérentes.
      }
    }
  }

  // Récupération : après une grosse perte, travailler le prochain tour du
  // joueur, une fois que l'adversaire a répondu.
  for (const g of games) {
    const moves = g.moves ?? []
    for (let index = 1; index < moves.length; index += 1) {
      const previous = moves[index - 1]
      const move = moves[index]
      if (!move.fen || !hasValidTrainingLine(move)) continue
      const previousBefore = g.color === 'white' ? previous.beforeCp : -previous.beforeCp
      const previousAfter = g.color === 'white' ? previous.afterCp : -previous.afterCp
      const previousLoss = winPercent(previousBefore) - winPercent(previousAfter)
      const currentEval = g.color === 'white' ? move.beforeCp : -move.beforeCp
      if (previousLoss < 10 || currentEval < -600) continue
      try {
        const solution = new Chess(move.fen).move({ from: move.bestUci!.slice(0, 2), to: move.bestUci!.slice(2, 4), promotion: move.bestUci![4] })
        const played = new Chess(move.fen).move(move.san)
        if (!solution || !played) continue
        const playedUci = played.from + played.to + (played.promotion ?? '')
        if (playedUci === move.bestUci) continue
        out.push({ fen: move.fen, best: solution.san, bestUci: move.bestUci!, played: move.san, playedUci, opponent: g.opponent,
        sourceGameId: g.id,
        sourcePly: move.ply, category: 'recovery', loss: 0 })
      } catch {
        // Ignorer les positions historiques incohérentes.
      }
    }
  }

  // Positions calmes : plusieurs coups silencieux validés par MultiPV sont acceptés.
  // Le but est de reconnaître une bonne décision, pas de deviner une unique réponse.
  for (const g of games) {
    for (const move of g.moves ?? []) {
      if (!move.fen || !move.bestUci || !move.goodMoveUcis || move.goodMoveUcis.length < 2) continue
      try {
        const acceptedUcis = [...new Set(move.goodMoveUcis)]
        if (!acceptedUcis.includes(move.bestUci)) continue
        const solution = new Chess(move.fen).move({
          from: move.bestUci.slice(0, 2),
          to: move.bestUci.slice(2, 4),
          promotion: move.bestUci[4],
        })
        if (!solution) continue
        out.push({
          fen: move.fen,
          best: solution.san,
          bestUci: move.bestUci,
          played: move.san,
          playedUci: move.playedUci ?? move.bestUci,
          acceptedUcis,
          opponent: g.opponent,
          sourceGameId: g.id,
          sourcePly: move.ply,
          category: 'calm-position',
          loss: move.calmMoveGapCp ?? 0,
        })
      } catch {
        // Une position ou une variante historique invalide est ignorée.
      }
    }
  }

  // Coups silencieux gagnants : la zone morte mesurée au labo maison. Le détecteur
  // géométrique ne voit qu'une fraction de ces coups (9/103 sur un corpus réel) ;
  // ici l'étiquette vient de la variante Stockfish : le meilleur coup est calme et
  // sa ligne gagne du matériel ou mate. L'exercice demande de le retrouver.
  for (const g of games) {
    for (const move of g.moves ?? []) {
      if (!move.fen || !move.bestUci || !move.bestPv) continue
      if (!hasValidTrainingLine(move)) continue
      if (!isQuietWinningMove(move.fen, move.bestUci, move.bestPv)) continue
      const playerBefore = g.color === 'white' ? move.beforeCp : -move.beforeCp
      const playerAfter = g.color === 'white' ? move.afterCp : -move.afterCp
      const realLoss = Math.max(0, playerBefore - playerAfter)
      let playedUci = move.playedUci
      if (!playedUci) {
        try {
          const played = new Chess(move.fen).move(move.san)
          if (played) playedUci = played.from + played.to + (played.promotion ?? '')
        } catch {
          // Les anciennes parties peuvent contenir une notation incomplète.
        }
      }
      if (!playedUci || playedUci === move.bestUci) continue
      try {
        const solution = new Chess(move.fen).move({
          from: move.bestUci.slice(0, 2),
          to: move.bestUci.slice(2, 4),
          promotion: move.bestUci[4],
        })
        if (!solution) continue
        out.push({
          fen: move.fen,
          best: solution.san,
          bestUci: move.bestUci,
          played: move.san,
          playedUci,
          opponent: g.opponent,
          sourceGameId: g.id,
          sourcePly: move.ply,
          category: 'quiet-win',
          loss: realLoss,
        })
      } catch {
        // Une position ou un coup ancien invalide ne doit pas bloquer les autres exercices.
      }
    }
  }

  // Construire une séance à partir des faiblesses réellement observées.
  // Les thèmes récurrents passent avant les signaux isolés ; à priorité égale,
  // les positions qui ont coûté le plus cher sont proposées en premier.
  const recommendations = buildTrainingRecommendations(detectSkillDiagnostics(games))
  // Les coups silencieux gagnants constituent une faiblesse à part : le signal vient
  // de Stockfish (coup gagnant joué à côté), pas du détecteur géométrique, volontairement
  // écarté des recommandations tant que sa fiabilité n'est pas prouvée.
  const quietWinMissed = out.filter((item) => item.category === 'quiet-win')
  if (quietWinMissed.length >= 3) {
    recommendations.push({
      themeId: 'quiet-win',
      title: 'Jouer les coups silencieux gagnants',
      reason: `${quietWinMissed.length} coups silencieux gagnants validés par Stockfish, joués à côté dans tes parties.`,
      practiceGoal: 'Après les échecs et les prises, cherche aussi le coup calme qui gagne : amélioration lente, préparation, restriction du contre-jeu.',
      confidence: 'recurring',
      missed: quietWinMissed.length,
      opportunities: quietWinMissed.length,
      gamesWithMisses: new Set(quietWinMissed.map((item) => item.sourceGameId)).size,
      priority: 1,
    })
  }
  // Le profil peut prioriser les exercices liés à une faiblesse persistante, sans écarter les autres.
  const profilePriority = new Map(buildPlayerProfile(games).trainingFocus.filter((item) => item.kind !== 'maintain').map((item, index) => [item.key, index] as const))
  // Les priorités pédagogiques combinent les signaux des parties et les réussites autonomes.
  // Une faiblesse récurrente reste prioritaire ; les résultats d'exercices n'agissent qu'après trois essais.
  const trainingProgress = summarizeTrainingProgress()
  const themeOrder = rankTrainingThemes(
    out.map((item) => item.category),
    recommendations,
    trainingProgress,
  )
  const themePriority = new Map(themeOrder.map((item, index) => [item.theme, index] as const))
  // Répertoire : une fiche par ligne d'ouverture rejouée au moins deux fois,
  // à la position de divergence avec le meilleur coup Stockfish de la partie source.
  // Le dedup ci-dessous garde la priorité aux exercices d'erreurs et tactiques.
  for (const line of buildRepertoire(games)) {
    out.push({
      fen: line.fen,
      best: line.bestSan,
      bestUci: line.bestUci,
      played: line.playedSan,
      playedUci: line.playedUci,
      opponent: line.opponent,
      sourceGameId: line.sourceGameId,
      sourcePly: line.sourcePly,
      category: 'opening',
      loss: line.loss,
    })
  }
  return out
    .filter((item, index, all) => all.findIndex((other) => other.fen === item.fen && other.bestUci === item.bestUci) === index)
    .sort((a, b) => {
      const aProfilePriority = profilePriority.get(trainingDomainForExercise(a.category, a.fen)) ?? Number.MAX_SAFE_INTEGER
      const bProfilePriority = profilePriority.get(trainingDomainForExercise(b.category, b.fen)) ?? Number.MAX_SAFE_INTEGER
      if (aProfilePriority !== bProfilePriority) return aProfilePriority - bProfilePriority
      const aPriority = themePriority.get(a.category) ?? Number.MAX_SAFE_INTEGER
      const bPriority = themePriority.get(b.category) ?? Number.MAX_SAFE_INTEGER
      if (aPriority !== bPriority) return aPriority - bPriority
      return b.loss - a.loss
    })
}

type Status = 'idle' | 'checking' | 'good' | 'alt' | 'bad' | 'solution'

const LEARNING_KEYS: Record<Exercise['category'], MsgKey> = {
  fork: 'x.learn.fork',
  'double-check': 'x.learn.doubleCheck',
  'hanging-piece': 'x.learn.hanging',
  conversion: 'x.learn.conversion',
  recovery: 'x.learn.recovery',
  endgame: 'x.learn.endgame',
  'calm-position': 'x.learn.calm',
  'quiet-win': 'x.learn.quietWin',
  opening: 'x.learn.opening',
  blunder: 'x.learn.review',
  mistake: 'x.learn.review',
  inaccuracy: 'x.learn.review',
}

const THEME_KEYS: Record<string, MsgKey> = {
  fork: 'x.theme.fork',
  'double-check': 'x.theme.doubleCheck',
  'hanging-piece': 'x.theme.hanging',
  conversion: 'x.theme.conversion',
  recovery: 'x.theme.recovery',
  endgame: 'x.theme.endgame',
  'calm-position': 'x.theme.calm',
  'quiet-win': 'x.theme.quietWin',
  opening: 'x.theme.opening',
  blunder: 'a.blunder',
  mistake: 'a.mistake',
  inaccuracy: 'a.inaccuracy',
}

export function Exercices() {
  const { t, s } = useSettings()
  const allItems = useMemo(build, [])
  const trainingAttempts = useMemo(loadTrainingAttempts, [])
  const dueReviews = useMemo(() => buildFsrsReviewQueue(
    allItems.map((item) => ({ exerciseId: exerciseReviewId(item.fen, item.bestUci), theme: item.category })),
    trainingAttempts,
  ), [allItems, trainingAttempts])
  const dueReviewIds = useMemo(() => new Set(dueReviews.map((item) => item.exerciseId)), [dueReviews])
  const weeklyPlan = useMemo(() => buildWeeklyPlan({
    exercises: allItems.map((item) => ({ exerciseId: exerciseReviewId(item.fen, item.bestUci), theme: item.category })),
    attempts: trainingAttempts,
    themes: allItems.map((item) => item.category),
    recommendations: buildTrainingRecommendations(detectSkillDiagnostics(loadGames())),
  }), [allItems, trainingAttempts])
  const [sessionMode, setSessionMode] = useState<'review' | 'new'>(() => dueReviews.length > 0 ? 'review' : 'new')
  const [threatMode, setThreatMode] = useState(false)
  // Exercice envoyé depuis l'analyse d'une partie : séance ciblée sur ce coup.
  const [pending] = useState(() => takePendingExercise())
  const pendingExercise = useMemo<Exercise | null>(() => {
    if (!pending) return null
    try {
      const solution = new Chess(pending.fen).move({
        from: pending.bestUci.slice(0, 2),
        to: pending.bestUci.slice(2, 4),
        promotion: pending.bestUci[4],
      })
      if (!solution) return null
      const played = new Chess(pending.fen).move(pending.played)
      if (!played) return null
      return {
        fen: pending.fen,
        best: solution.san,
        bestUci: pending.bestUci,
        played: played.san,
        playedUci: played.from + played.to + (played.promotion ?? ''),
        opponent: pending.opponent,
        sourceGameId: pending.gameId,
        sourcePly: pending.ply,
        category: pending.category,
        loss: pending.loss,
      }
    } catch {
      return null
    }
  }, [pending])
  const [selectedTheme, setSelectedTheme] = useState<'all' | Exercise['category']>('all')
  const [sessionLength, setSessionLength] = useState<'5' | '10' | '20' | 'all'>('10')
  const [started, setStarted] = useState(pendingExercise !== null)
  const items = useMemo(() => {
    if (pendingExercise) return [pendingExercise]
    const matching = selectedTheme === 'all' ? allItems : allItems.filter((item) => item.category === selectedTheme)
    const pool = sessionMode === 'review'
      ? sortExercisesByDueReview(
          matching.filter((item) => dueReviewIds.has(exerciseReviewId(item.fen, item.bestUci))),
          dueReviews,
        )
      : matching
    return sessionLength === 'all' ? pool : pool.slice(0, Number(sessionLength))
  }, [allItems, selectedTheme, sessionLength, pendingExercise, sessionMode, dueReviewIds, dueReviews])
  const [i, setI] = useState(0)
  const exerciseStartedAt = useRef(Date.now())
  useEffect(() => {
    exerciseStartedAt.current = Date.now()
  }, [i, started])
  const [boardFen, setBoardFen] = useState(items[0]?.fen ?? '')
  const [status, setStatus] = useState<Status>('idle')
  const [firstTry, setFirstTry] = useState(true)
  const [hint, setHint] = useState(false)
  const [score, setScore] = useState(0)
  const [lastSan, setLastSan] = useState('')
  const [lostPct, setLostPct] = useState(0)
  const [exploring, setExploring] = useState(false)
  const [explorationHistory, setExplorationHistory] = useState<string[]>([])
  const [explorationStartFen, setExplorationStartFen] = useState('')
  const progress = useMemo(() => summarizeTrainingProgress(), [i])
  // Transfert vers les parties : « tu entraînes ce motif, en rates-tu moins depuis ? ».
  const followUp = useMemo(() => buildTrainingFollowUp(loadGames(), loadTrainingAttempts()), [i])

  if (threatMode) return <ThreatTraining onBack={() => setThreatMode(false)} />

  if (!pendingExercise && allItems.length === 0) {
    return (
      <main className="page">
        <h1 style={{ fontSize: 36 }}>{t('nav.train')}</h1>
        <div className="empty">
          <p className="muted" style={{ margin: 0 }}>{t('x.empty')}</p>
          <Link className="btn" to="/import">{t('import.start')}</Link>
          <button className="btn ghost" onClick={() => setThreatMode(true)}>{s.lang === 'fr' ? 'Travailler les menaces adverses' : 'Train opponent threats'}</button>
        </div>
        <Link className="btn ghost" to="/puzzles" style={{ alignSelf: 'flex-start' }}>{t('p.link')}</Link>
      </main>
    )
  }
  const completeExercise = () => {
    const outcome = status === 'solution'
      ? 'solution'
      : firstTry && !hint
        ? 'independent'
        : 'assisted'
    void recordTrainingAttempt({
      exerciseId: exerciseReviewId(ex.fen, ex.bestUci),
      theme: ex.category,
      domain: trainingDomainForExercise(ex.category, ex.fen),
      outcome,
      hintUsed: hint,
      durationMs: Date.now() - exerciseStartedAt.current,
    })
  }
  const reset = (n: number) => { setI(n); setBoardFen(items[n]?.fen ?? ''); setStatus('idle'); setHint(false); setFirstTry(true); setExploring(false); setExplorationHistory([]); setExplorationStartFen('') }
  if (!started) {
    const themeOptions = [...new Set(allItems.map((item) => item.category))]
    return (
      <main className="page">
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 18, maxWidth: 720 }}>
          <div>
            <h1 style={{ fontSize: 30 }}>{t('x.sessionTitle')}</h1>
            <p className="muted" style={{ margin: '8px 0 0' }}>{t('x.sessionIntro')}</p>
            <button className="btn ghost" style={{ marginTop: 12 }} onClick={() => setThreatMode(true)}>{s.lang === 'fr' ? 'Nouvelle séance : voir les menaces adverses' : 'New session: spot opponent threats'}</button>
          </div>
          <div className="tabrow" role="group" aria-label={s.lang === 'fr' ? 'Type de séance' : 'Session type'}>
            <button className={sessionMode === 'review' ? 'btn' : 'btn ghost'} disabled={dueReviews.length === 0} onClick={() => setSessionMode('review')}>
              {s.lang === 'fr' ? `Révisions dues (${dueReviews.length})` : `Due reviews (${dueReviews.length})`}
            </button>
            <button className={sessionMode === 'new' ? 'btn' : 'btn ghost'} onClick={() => setSessionMode('new')}>
              {s.lang === 'fr' ? 'Tous les exercices' : 'All exercises'}
            </button>
          </div>
          {sessionMode === 'review' && dueReviews.length === 0 && (
            <p className="muted" style={{ margin: 0 }}>{s.lang === 'fr' ? 'Aucune révision à faire pour le moment.' : 'No reviews are due right now.'}</p>
          )}
          <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontWeight: 600 }}>
            {t('x.sessionTheme')}
            <select value={selectedTheme} onChange={(event) => setSelectedTheme(event.target.value as 'all' | Exercise['category'])} style={{ background: 'var(--bg)', color: 'var(--ink)', border: '1px solid var(--line)', borderRadius: 10, padding: '12px 14px', font: 'inherit' }}>
              <option value="all">{t('x.sessionAllThemes')}</option>
              {themeOptions.map((theme) => <option key={theme} value={theme}>{t(THEME_KEYS[theme])}</option>)}
            </select>
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontWeight: 600 }}>
            {t('x.sessionLength')}
            <select value={sessionLength} onChange={(event) => setSessionLength(event.target.value as '5' | '10' | '20' | 'all')} style={{ background: 'var(--bg)', color: 'var(--ink)', border: '1px solid var(--line)', borderRadius: 10, padding: '12px 14px', font: 'inherit' }}>
              <option value="5">{t('x.sessionFive')}</option>
              <option value="10">{t('x.sessionTen')}</option>
              <option value="20">{t('x.sessionTwenty')}</option>
              <option value="all">{t('x.sessionAll')}</option>
            </select>
          </label>
          <p className="muted" style={{ margin: 0 }}>{t('x.sessionAvailable').replace('{n}', String(items.length))}</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: 14, borderRadius: 10, background: 'var(--bg)', border: '1px solid var(--line)' }}>
            <b>{s.lang === 'fr' ? 'Plan de la semaine' : 'Weekly plan'}</b>
            <span className="muted" style={{ fontSize: 14 }}>
              {s.lang === 'fr'
                ? `${weeklyPlan.dueThisWeek} révisions dues cette semaine · ~${weeklyPlan.minutesPerWeek} min · ${weeklyPlan.sessionsPerWeek} séance(s)`
                : `${weeklyPlan.dueThisWeek} reviews due this week · ~${weeklyPlan.minutesPerWeek} min · ${weeklyPlan.sessionsPerWeek} session(s)`}
            </span>
            <span className="muted" style={{ fontSize: 13 }}>
              {s.lang === 'fr' ? 'Correction' : 'Correction'} : {weeklyPlan.buckets.correction} min · Consolidation : {weeklyPlan.buckets.consolidation} min · {s.lang === 'fr' ? 'Entretien' : 'Maintenance'} : {weeklyPlan.buckets.entretien} min
            </span>
            <span className="muted" style={{ fontSize: 13 }}>
              {weeklyPlan.measured
                ? (s.lang === 'fr' ? 'Temps mesuré sur tes tentatives récentes.' : 'Time measured from your recent attempts.')
                : (s.lang === 'fr' ? 'Temps estimé : chronomètre tes prochaines séances pour affiner.' : 'Estimated time: time your next sessions to refine it.')}
            </span>
          </div>
          <button className="btn" disabled={items.length === 0} onClick={() => { setI(0); setBoardFen(items[0]?.fen ?? ''); setStatus('idle'); setHint(false); setFirstTry(true); setScore(0); setStarted(true) }}>{t('x.sessionStart')}</button>
        </section>
        <Link className="btn ghost" to="/bilan" style={{ alignSelf: 'flex-start' }}>{t('x.quit')}</Link>
      </main>
    )
  }
  if (i >= items.length) {
    return (
      <main className="page">
        <h1 style={{ fontSize: 36 }}>{t('x.done')}</h1>
        <p className="muted">{t('x.score').replace('{n}', String(score)).replace('{total}', String(items.length))}</p>
        <div className="row" style={{ gap: 12 }}>
          <button className="btn" onClick={() => { setScore(0); reset(0) }}>{t('x.again')}</button>
          {pending && <Link className="btn" to={`/parties/${encodeURIComponent(pending.gameId)}`}>{t('x.practiceBack')}</Link>}
          <Link className="btn ghost" to="/puzzles">{t('p.link')}</Link>
          <Link className="btn ghost" to="/bilan">{t('x.quit')}</Link>
        </div>
      </main>
    )
  }

  const ex = items[i]
  const flip = ex.fen.split(' ')[1] === 'b'
  const solved = status === 'good' || status === 'alt' || status === 'solution'
  // Contexte de review : pourquoi cet exercice est dans la file (retard + série en cours).
  const currentReview = sessionMode === 'review'
    ? new Map(dueReviews.map((review) => [review.exerciseId, review])).get(exerciseReviewId(ex.fen, ex.bestUci))
    : undefined

  const onMove = (from: string, to: string, promotion?: string) => {
    if (status !== 'idle') {
      if (!exploring || !['good', 'alt', 'solution'].includes(status)) return false
      try {
        const position = new Chess(boardFen)
        const move = position.move({ from, to, promotion })
        if (!move) return false
        setExplorationHistory((history) => [...history, boardFen])
        setBoardFen(position.fen())
        return true
      } catch {
        return false
      }
    }
    let after: Chess
    let san: string
    try {
      after = new Chess(ex.fen)
      san = after.move({ from, to, promotion }).san
    } catch {
      return false
    }
    const uci = from + to + (promotion ?? '')
    setBoardFen(after.fen())
    setLastSan(san)
    if (uci === ex.bestUci || ex.acceptedUcis?.includes(uci)) {
      setStatus(uci === ex.bestUci ? 'good' : 'alt')
      if (firstTry) setScore((x) => x + 1)
      return true
    }
    // Un autre coup peut être très bon : on le compare au meilleur coup avec le moteur.
    setStatus('checking')
    liveEvalBatch([ex.fen, after.fen()])
      .then(([bestEv, myEv]) => {
        const turn = ex.fen.split(' ')[1]
        const mine = (cp: number) => (turn === 'w' ? cp : -cp)
        const bestWin = winPercent(mine(bestEv.whiteCp))
        const myWin = winPercent(mine(myEv.whiteCp))
        const drop = Math.max(0, Math.round(bestWin - myWin))
        setLostPct(drop)
        if (drop <= 7) {
          setStatus('alt')
          if (firstTry) setScore((x) => x + 1)
        } else {
          setStatus('bad')
          setFirstTry(false)
        }
      })
      .catch(() => { setStatus('bad'); setFirstTry(false); setLostPct(0) })
    return true
  }

  const arrows: Arrow[] =
    status === 'solution' || (status === 'bad' && false)
      ? [{ from: ex.bestUci.slice(0, 2), to: ex.bestUci.slice(2, 4), color: 'good' }]
      : []
  const retry = () => { setBoardFen(ex.fen); setStatus('idle'); setExploring(false); setExplorationHistory([]); setExplorationStartFen('') }
  const showSolution = () => { setBoardFen(ex.fen); setStatus('solution'); setExploring(false); setExplorationHistory([]); setExplorationStartFen('') }
  const startExploring = () => { setExplorationStartFen(boardFen); setExplorationHistory([]); setExploring(true) }
  const undoExploration = () => {
    if (explorationHistory.length === 0) return
    setBoardFen(explorationHistory[explorationHistory.length - 1])
    setExplorationHistory((history) => history.slice(0, -1))
  }
  const resetExploration = () => { setBoardFen(explorationStartFen || ex.fen); setExplorationHistory([]) }
  const msgColor = status === 'bad' ? 'var(--bad)' : 'var(--good)'

  return (
    <main className="page">
      <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="chart-head">
          <h1 style={{ fontSize: 30 }}>{t('x.n').replace('{n}', String(i + 1)).replace('{total}', String(items.length))}</h1>
          {pending && <Link className="crumb" to={`/parties/${encodeURIComponent(pending.gameId)}`}>{t('x.practiceBack')}</Link>}
          <Link className="crumb" to="/puzzles">{t('p.link')}</Link>
          <Link className="crumb" to="/bilan">{t('x.quit')}</Link>
        </div>
        <div role="progressbar" aria-label={t('nav.train')} aria-valuemin={0} aria-valuemax={items.length} aria-valuenow={i} style={{ height: 8, borderRadius: 99, background: 'var(--raised)', overflow: 'hidden' }}>
          <div style={{ width: `${(i / items.length) * 100}%`, height: '100%', background: 'var(--accent)', borderRadius: 99 }} />
        </div>
      </section>
      <section className="row" style={{ gap: 28, alignItems: 'flex-start' }}>
        <div className="card board-card">
          <Board fen={boardFen} flip={flip} highlight={hint && status === 'idle' ? [ex.bestUci.slice(0, 2)] : []} arrows={arrows} onMove={status === 'idle' || (exploring && solved) ? onMove : undefined} />
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8, padding: '0 4px 2px', fontSize: 14 }}>
            <span style={{ fontWeight: 600 }}>{t(flip ? 'x.blackToMove' : 'x.whiteToMove')}</span>
            <span className="muted">{t('x.from').replace('{opp}', ex.opponent)}</span>
          </div>
        </div>
        <div className="side-col">
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h2 style={{ fontSize: 20 }}>{t('x.q2')}</h2>
            <p className="muted" style={{ margin: 0 }}>{t('x.play')}</p>
            {currentReview && (
              <p className="muted" style={{ margin: 0, fontSize: 13 }}>
                {t('x.reviewContext')
                  .replace('{overdue}', formatOverdue(Date.now() - currentReview.dueAt, t))
                  .replace('{n}', String(currentReview.repetitions))}
              </p>
            )}
            {status === 'idle' && (
              <button className="btn ghost" onClick={() => setHint(true)} style={{ alignSelf: 'flex-start' }}>{t('x.hint')}</button>
            )}
            {hint && status === 'idle' && <p className="muted" style={{ margin: 0 }}>{t('x.hintText')}</p>}
            {status === 'checking' && <p className="muted" style={{ margin: 0 }}>{t('x.checking')}</p>}
          </div>
          {(solved || status === 'bad') && (
            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12, borderColor: msgColor }}>
              <h2 style={{ fontSize: 20, color: msgColor }}>
                {status === 'good' ? t('x.good') : status === 'alt' ? t('x.alt') : status === 'solution' ? t('x.solution') : t('x.bad')}
              </h2>
              <p style={{ margin: 0 }}>
                {status === 'good' && t('x.goodText')}
                {status === 'alt' && t('x.altText').replace('{move}', lastSan).replace('{best}', ex.best)}
                {status === 'bad' && t('x.badText2').replace('{move}', lastSan).replace('{loss}', String(lostPct))}
                {status === 'solution' && t('x.badText').replace('{best}', ex.best)}
              </p>
              {status === 'bad' ? (
                <div className="tabrow">
                  <button className="btn" onClick={retry}>{t('x.retry')}</button>
                  <button className="btn ghost" onClick={showSolution}>{t('x.showSolution')}</button>
                </div>
              ) : (
                <>
                  <button className="btn block" onClick={() => { completeExercise(); reset(i + 1) }}>{i + 1 >= items.length ? t('x.finish') : t('x.next')}</button>
                  {!exploring ? (
                    <button className="btn ghost block" onClick={startExploring}>{t('x.explore')}</button>
                  ) : (
                    <div className="tabrow">
                      <button className="btn ghost" onClick={undoExploration} disabled={explorationHistory.length === 0}>{t('x.exploreUndo')}</button>
                      <button className="btn ghost" onClick={resetExploration}>{t('x.exploreReset')}</button>
                      <button className="btn ghost" onClick={() => setExploring(false)}>{t('x.exploreClose')}</button>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '20px 24px' }}>
            <h3 style={{ margin: 0, font: "600 13px 'Inter', sans-serif", letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--muted)' }}>{t('x.origin')}</h3>
            <p style={{ margin: 0, fontSize: 15 }}>
              {t('x.originText').replace('{opp}', ex.opponent).replace('{n}', String(ex.fen.split(' ')[5] ?? '1'))}{' '}
              <span className="badge" style={{ background: ex.category === 'blunder' ? 'var(--bad)' : 'var(--warn)', marginLeft: 6, verticalAlign: 'middle' }}>{ex.category === 'fork' ? 'Fourchette à trouver' : ex.category === 'double-check' ? 'Échec double à trouver' : ex.category === 'hanging-piece' ? 'Pièce à ne pas laisser en prise' : ex.category === 'conversion' ? t('x.theme.conversion') : ex.category === 'recovery' ? t('x.theme.recovery') : ex.category === 'endgame' ? t('x.theme.endgame') : ex.category === 'calm-position' ? t('x.theme.calm') : ex.category === 'quiet-win' ? t('x.theme.quietWin') : ex.category === 'opening' ? t('x.theme.opening') : t(ex.category === 'blunder' ? 'a.blunder' : 'a.mistake')}</span>
            </p>
            {ex.sourceGameId && (
              <Link
                className="crumb"
                to={`/parties/${encodeURIComponent(ex.sourceGameId)}${typeof ex.sourcePly === 'number' ? `?coup=${ex.sourcePly}` : ''}`}
              >
                {s.lang === 'fr' ? 'Revoir la position dans la partie d’origine' : 'Revisit this position in the source game'}
              </Link>
            )}
          </div>
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '20px 24px' }}>
            <h3 style={{ margin: 0, font: "600 13px 'Inter', sans-serif", letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--muted)' }}>{t('x.learn.title')}</h3>
            <p style={{ margin: 0, fontSize: 14, lineHeight: 1.55 }}>{t(LEARNING_KEYS[ex.category])}</p>
          </div>
          {progress.length > 0 && (
            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '20px 24px' }}>
              <h3 style={{ margin: 0, font: "600 13px 'Inter', sans-serif", letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--muted)' }}>{t('x.progress')}</h3>
              {progress
                .slice()
                .sort((a, b) => b.attempts - a.attempts)
                .map((p) => {
                  const themeKey = THEME_KEYS[p.theme]
                  return (
                    <div key={p.theme} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', fontSize: 14 }}>
                        <b>{themeKey ? t(themeKey) : p.theme}</b>
                        <span className="muted">
                          {t('x.progressAttempts').replace('{n}', String(p.attempts))} · {t(`x.trend.${p.trend}` as MsgKey)}
                        </span>
                      </div>
                      {p.recentIndependentRate !== null && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <div style={{ flex: 1, height: 6, borderRadius: 99, background: 'var(--raised)', overflow: 'hidden' }}>
                            <div style={{ width: `${Math.round(p.recentIndependentRate * 100)}%`, height: '100%', background: 'var(--accent)', borderRadius: 99 }} />
                          </div>
                          <span className="mono" style={{ fontSize: 12, color: 'var(--muted)' }}>
                            {t('x.progressRate').replace('{n}', String(Math.round(p.recentIndependentRate * 100)))}
                          </span>
                        </div>
                      )}
                      {(() => {
                        const item = followUp.find((f) => f.theme === p.theme)
                        if (!item || item.verdict === 'insufficient') return null
                        const color = item.verdict === 'improving' ? 'var(--good)' : item.verdict === 'declining' ? 'var(--bad)' : 'var(--muted)'
                        return (
                          <span style={{ fontSize: 13, color }}>
                            {t('x.followUp')
                              .replace('{before}', String(Math.round((item.missedBefore / item.opportunitiesBefore) * 100)))
                              .replace('{after}', String(Math.round((item.missedAfter / item.opportunitiesAfter) * 100)))
                              .replace('{n}', String(item.opportunitiesAfter))}
                          </span>
                        )
                      })()}
                    </div>
                  )
                })}
            </div>
          )}
        </div>
      </section>
    </main>
  )
}
