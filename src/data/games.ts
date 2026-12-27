import type { ErrorCategory } from '../chess/parse'
import { getItem, setItem, setItemAndWait } from './storage'
import { isAnalyzedGame } from './gameValidation'

export interface MoveRecord {
  ply: number
  san: string
  beforeCp: number
  afterCp: number
  fen?: string // position avant mon coup
  bestUci?: string // meilleur coup selon Stockfish
  bestPv?: string[] // variante principale Stockfish, en UCI (peut être absente sur les anciennes analyses)
  playedUci?: string // coup réellement joué, en UCI
  // Mat forcé vu par Stockfish (en coups, point de vue du joueur à chaque fois). Absent sur les anciennes analyses.
  bestMate?: number | null // avant le coup : N > 0 = je peux mater en N ; null = pas de mat annoncé
  afterMate?: number | null // après le coup joué : N >= 0 = je garde un mat forcé (0 = mat donné) ; null = plus de mat
  beforeDepth?: number // profondeur réellement atteinte pour évaluer la position avant mon coup
  afterDepth?: number // profondeur réellement atteinte pour évaluer la position après mon coup
  // Moments clés seulement : 2e meilleur coup Stockfish et son écart avec le 1er (points de chances de gain).
  secondUci?: string
  secondGapWp?: number
  /** Engine-verified quiet alternatives within the calm-position score window. */
  goodMoveUcis?: string[]
  calmMoveGapCp?: number
  // Pendule (en secondes), absent sur les anciennes analyses et les parties sans horodatage.
  baseSeconds?: number
  clockBefore?: number
  spentSeconds?: number
}

export interface AnalyzedPly {
  ply: number
  color: 'white' | 'black'
  san: string
  fen: string
  beforeCp: number
  afterCp: number
  lossCp: number
  dropWinPct: number
  category: ErrorCategory | null
  playedUci?: string
  bestUci?: string
  bestSan?: string
  bestPv?: string[]
  bestMate: number | null
  afterMate: number | null
  depth?: number // profondeur réellement atteinte pour évaluer cette position
}

export interface MoveError {
  ply: number
  san: string
  lossCp: number
  category: ErrorCategory
  fen?: string
  bestUci?: string
  bestSan?: string
  playedUci?: string
}

export interface AnalysisProfile {
  id: string
  baseDepth: number
  deepDepth: number
  skillLevel: number
  multiPv: number
  deepMaxPositions: number
  deepMinDropWinPct: number
  calmDepth: number
  calmMultiPv: number
  calmMaxPositions: number
}

export interface AnalyzedGame {
  id: string
  opponent: string
  color: 'white' | 'black'
  result: 'win' | 'loss' | 'draw'
  date: string
  url: string
  timeClass: string
  /** Backend utilisé pour cette analyse ; absent sur les parties importées avant le suivi du moteur. */
  engineKind?: 'wasm' | 'asm'
  /** Identifiant UCI exact annoncé par Stockfish, utile pour comparer des analyses. */
  engineName?: string
  /** Paramètres de calcul ; absents des parties analysées avant leur enregistrement. */
  analysisProfile?: AnalysisProfile
  myRating?: number
  oppRating?: number
  moves?: MoveRecord[]
  // Analyse Stockfish de chaque demi-coup, pour les deux camps (absente sur les anciennes parties).
  allMoves?: AnalyzedPly[]
  errors: MoveError[]
  // partie complète, pour la rejouer et tracer la courbe (absent des anciennes analyses)
  allSans?: string[]
  allFens?: string[]
  allCp?: number[] // évaluation (point de vue Blancs) de chaque position
}

export const GAMES_KEY = 'tempo.games'
// La limite de 30 venait de localStorage ; IndexedDB permet d'en garder bien plus.

export function loadGames(): AnalyzedGame[] {
  const stored = getItem<unknown>(GAMES_KEY)
  // Les entrées invalides (corrompues ou d'un format historique incomplet)
  // sont mises en quarantaine : elles ne plantent pas l'app ni ne faussent
  // les statistiques, au lieu d'être chargées telles quelles.
  return Array.isArray(stored) ? stored.filter(isAnalyzedGame) : []
}

export function saveGames(games: AnalyzedGame[]): void {
  const existing = loadGames().filter((g) => !games.some((n) => n.id === g.id))
  setItem(GAMES_KEY, [...existing, ...games])
}

export function findGame(id: string): AnalyzedGame | undefined {
  return loadGames().find((g) => g.id === id)
}


/** Enregistre les parties et attend la confirmation avant de quitter le parcours d'import. */
let pendingSave: Promise<void> = Promise.resolve()

export function saveGamesAndWait(games: AnalyzedGame[]): Promise<void> {
  // À la file : deux écritures simultanées partiraient de la même liste et l'une effacerait l'autre.
  const save = pendingSave.then(async () => {
    const existing = loadGames().filter((g) => !games.some((n) => n.id === g.id))
    await setItemAndWait(GAMES_KEY, [...existing, ...games])
  })
  pendingSave = save.catch(() => undefined)
  return save
}
