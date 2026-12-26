import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Board } from '../components/Board'
import { useSettings } from '../SettingsProvider'
import { buildThreatExercises, threatOptionLabel } from '../analysis/threatExercises'
import { loadTrainingAttempts, recordTrainingAttempt } from '../data/trainingProgress'
import { buildSpacedReviewQueue, sortByDueReview } from '../analysis/spacedReview'

export function ThreatTraining({ onBack }: { onBack: () => void }) {
  const allExercises = useMemo(buildThreatExercises, [])
  const attempts = useMemo(loadTrainingAttempts, [])
  const dueReviews = useMemo(() => buildSpacedReviewQueue(
    allExercises.map((exercise) => ({ exerciseId: `threat|${exercise.id}`, theme: 'opponent-threat' })),
    attempts,
  ), [allExercises, attempts])
  const exercises = useMemo(() => sortByDueReview(allExercises, (exercise) => `threat|${exercise.id}`, dueReviews), [allExercises, dueReviews])
  const { s } = useSettings()
  const language = s.lang
  const [index, setIndex] = useState(0)
  const [selected, setSelected] = useState('')
  const [status, setStatus] = useState<'idle' | 'wrong' | 'correct' | 'solution'>('idle')
  const [firstTry, setFirstTry] = useState(true)
  const [hint, setHint] = useState(false)
  const [score, setScore] = useState(0)

  if (exercises.length === 0) {
    return (
      <main className="page">
        <h1 style={{ fontSize: 30 }}>{language === 'fr' ? 'Voir les menaces' : 'Spot the threat'}</h1>
        <div className="empty">
          <p className="muted">{language === 'fr'
            ? 'Pas encore de position claire à travailler. Analyse quelques parties supplémentaires : Tempo ne propose que les menaces avec une cible unique et vérifiable.'
            : 'No clear positions to train yet. Analyze a few more games: Tempo only includes positions with one unique, verifiable target.'}</p>
        </div>
        <button className="btn ghost" onClick={onBack}>{language === 'fr' ? 'Retour aux exercices' : 'Back to exercises'}</button>
      </main>
    )
  }

  if (index >= exercises.length) {
    return (
      <main className="page">
        <h1 style={{ fontSize: 30 }}>{language === 'fr' ? 'Séance terminée' : 'Session complete'}</h1>
        <p className="muted">{language === 'fr'
          ? `${score} bonne(s) réponse(s) au premier essai sur ${exercises.length}.`
          : `${score} correct first-try answer(s) out of ${exercises.length}.`}</p>
        <div className="row" style={{ gap: 12 }}>
          <button className="btn" onClick={() => { setIndex(0); setScore(0); setSelected(''); setStatus('idle'); setFirstTry(true); setHint(false) }}>
            {language === 'fr' ? 'Recommencer' : 'Start again'}
          </button>
          <button className="btn ghost" onClick={onBack}>{language === 'fr' ? 'Retour aux exercices' : 'Back to exercises'}</button>
        </div>
      </main>
    )
  }

  const exercise = exercises[index]
  const sideToMove = exercise.fen.split(' ')[1]
  const flip = sideToMove === 'b'
  const targetName = threatOptionLabel({ square: exercise.targetSquare, piece: exercise.targetPiece }, language)
  const finish = async (outcome: 'independent' | 'assisted' | 'solution') => {
    await recordTrainingAttempt({
      exerciseId: `threat|${exercise.id}`,
      theme: 'opponent-threat',
      domain: 'antiblunder',
      outcome,
      hintUsed: hint,
    })
  }
  const choose = (square: string) => {
    if (status === 'correct' || status === 'solution') return
    setSelected(square)
    if (square === exercise.targetSquare) {
      setStatus('correct')
      if (firstTry && !hint) setScore((value) => value + 1)
      void finish(firstTry && !hint ? 'independent' : 'assisted')
    } else {
      setStatus('wrong')
      setFirstTry(false)
    }
  }
  const reveal = () => {
    setSelected(exercise.targetSquare)
    setStatus('solution')
    void finish('solution')
  }

  return (
    <main className="page">
      <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="chart-head">
          <h1 style={{ fontSize: 30 }}>{language === 'fr' ? 'Voir les menaces' : 'Spot the threat'}</h1>
          <span className="muted">{index + 1} / {exercises.length}</span>
          {dueReviews.length > 0 && <span className="muted">{language === 'fr' ? `${dueReviews.length} révision(s) due(s) en premier` : `${dueReviews.length} due review(s) first`}</span>}
          <button className="btn ghost" onClick={onBack}>{language === 'fr' ? 'Quitter' : 'Leave'}</button>
        </div>
        <div role="progressbar" aria-label="Progress" aria-valuemin={0} aria-valuemax={exercises.length} aria-valuenow={index} style={{ height: 8, borderRadius: 99, background: 'var(--raised)', overflow: 'hidden' }}>
          <div style={{ width: `${(index / exercises.length) * 100}%`, height: '100%', background: 'var(--accent)', borderRadius: 99 }} />
        </div>
      </section>
      <section className="row" style={{ gap: 28, alignItems: 'flex-start' }}>
        <div className="card board-card">
          <Board fen={exercise.fen} flip={flip} highlight={selected ? [selected] : []} />
          <p className="muted" style={{ margin: '10px 4px 0', fontSize: 14 }}>
            {language === 'fr' ? `Position de ta partie contre ${exercise.opponent}` : `Position from your game against ${exercise.opponent}`}
          </p>
          <Link className="crumb" to={`/parties/${encodeURIComponent(exercise.sourceGameId)}`}>
            {language === 'fr' ? `Revoir la partie · demi-coup ${exercise.sourcePly}` : `Review source game · ply ${exercise.sourcePly}`}
          </Link>
        </div>
        <div className="side-col">
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h2 style={{ fontSize: 20 }}>{language === 'fr'
              ? 'Quelle pièce ton adversaire attaque-t-il sans qu’elle soit défendue ?'
              : 'Which of your pieces is attacked and undefended?'}</h2>
            <p className="muted" style={{ margin: 0 }}>{language === 'fr'
              ? 'Repère une pièce importante que l’adversaire pourrait capturer au prochain coup. Choisis sa case.'
              : 'Find an important piece your opponent could capture on the next move. Choose its square.'}</p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
              {exercise.options.map((option) => (
                <button key={option.square} className={selected === option.square ? 'btn' : 'btn ghost'} disabled={status === 'correct' || status === 'solution'} onClick={() => choose(option.square)}>
                  {threatOptionLabel(option, language)}
                </button>
              ))}
            </div>
            {status === 'idle' && (
              <button className="btn ghost" onClick={() => setHint(true)} disabled={hint}>
                {language === 'fr' ? 'Indice' : 'Hint'}
              </button>
            )}
            {hint && status === 'idle' && (
              <p className="muted" style={{ margin: 0 }}>
                {language === 'fr' ? 'Cherche une pièce attaquée par au moins une pièce adverse.' : 'Look for a piece attacked by at least one enemy piece.'}
              </p>
            )}
            {status === 'wrong' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <p style={{ color: 'var(--bad)', margin: 0 }}>{language === 'fr' ? 'Pas celle-ci. Réessaie.' : 'Not this one. Try again.'}</p>
                <button className="btn ghost" onClick={reveal}>{language === 'fr' ? 'Voir la réponse' : 'Show answer'}</button>
              </div>
            )}
            {(status === 'correct' || status === 'solution') && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <p style={{ color: status === 'correct' ? 'var(--good)' : 'var(--warn)', margin: 0 }}>
                  {status === 'correct'
                    ? (language === 'fr' ? 'Bien vu ! Cette pièce est attaquée et sans défense.' : 'Well spotted! This piece is attacked and undefended.')
                    : (language === 'fr' ? `La pièce menacée était : ${targetName}.` : `The threatened piece was: ${targetName}.`)}
                </p>
                <p className="muted" style={{ margin: 0 }}>
                  {language === 'fr' ? 'Avant de jouer, vérifie toujours les pièces adverses qui attaquent tes pièces importantes.' : 'Before moving, always scan which enemy pieces attack your valuable pieces.'}
                </p>
                <button className="btn" onClick={() => {
                  setIndex((value) => value + 1)
                  setSelected('')
                  setStatus('idle')
                  setFirstTry(true)
                  setHint(false)
                }}>{language === 'fr' ? 'Suivant' : 'Next'}</button>
              </div>
            )}
          </div>
        </div>
      </section>
    </main>
  )
}
