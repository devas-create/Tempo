// Transfert d'une erreur de partie vers une séance d'exercices ciblée.
// La position passe par sessionStorage : un seul exercice, consommé une fois.

export interface PendingExercise {
  gameId: string
  ply: number
  fen: string
  best: string
  bestUci: string
  played: string
  playedUci: string
  opponent: string
  category: 'blunder' | 'mistake' | 'inaccuracy'
  loss: number
}

const KEY = 'tempo.pending-exercise'

export function savePendingExercise(exercise: PendingExercise): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(exercise))
  } catch {
    // sessionStorage indisponible : le bouton retombera sur la page Exercices normale.
  }
}

export function takePendingExercise(): PendingExercise | null {
  try {
    const raw = sessionStorage.getItem(KEY)
    if (!raw) return null
    sessionStorage.removeItem(KEY)
    const parsed = JSON.parse(raw) as PendingExercise
    if (
      typeof parsed?.fen === 'string' &&
      typeof parsed?.bestUci === 'string' &&
      typeof parsed?.played === 'string' &&
      typeof parsed?.opponent === 'string'
    ) {
      return parsed
    }
    return null
  } catch {
    return null
  }
}
