// Labo maison : les parties analysées servent de corpus, la variante Stockfish sert de juge.
// Contrairement au lab Lichess (rappel indicatif sur puzzles étiquetés), ici l'étiquette est
// une preuve causale sur la variante du moteur — le même standard que les annonces du Bilan.
// Pour chaque position analysée (meilleur coup Stockfish + sa variante) :
// - « allumé » : le détecteur géométrique reconnaît un motif sur le meilleur coup ;
// - « prouvé » : la variante montre ce motif aboutir (gain de matériel ou mat) ;
// - le bruit = allumé sans preuve : c'est le plafond de bruit des annonces du Bilan
//   (une annonce ne part qu'avec preuve, donc le Bilan réel est au-dessous de ce plafond).
// Étiquette moteur indépendante pour le coup silencieux : meilleur coup sans prise, sans
// échec, sans promotion, dont la variante gagne du matériel. Elle mesure la couverture du
// détecteur sur les coups calmes gagnants, y compris en finale — le point mort du lab Lichess.
// Limites : les analyses sans variante (anciennes) sont exclues ; la variante peut être
// tronquée (une preuve absente n'est pas une preuve d'absence) ; le périmètre est le premier
// coup de la variante, comme le chemin « occasion manquée » du Bilan.

import { Chess } from 'chess.js'
import { followLine } from './claimProof'
import { playUci } from './tacticalPatterns'
import { themesCreatedBy, type DiagnosticThemeId } from './skillDiagnostics'
import { motifProven } from './motifProof'

export interface EngineCorpusSample {
  sampleId: string
  gameIndex: number
  ply: number
  fen: string
  bestUci: string
  bestPv: string[]
  playedUci?: string
  /** Thèmes que le détecteur allume sur le meilleur coup. */
  flagged: DiagnosticThemeId[]
  /** Parmi les thèmes allumés, ceux que la variante moteur prouve. */
  proved: DiagnosticThemeId[]
  /** Étiquette moteur indépendante : meilleur coup silencieux gagnant. */
  engineQuiet: boolean
}

export interface EngineCorpusManifest {
  schemaVersion: 1
  createdAt: string
  source: 'analyzed-games-engine-pv'
  samples: EngineCorpusSample[]
}

export interface CorpusGameInput {
  moves?: {
    ply?: number
    fen?: string
    bestUci?: string
    bestPv?: string[]
    playedUci?: string
  }[]
}

export interface CorpusLabRow {
  /** Positions où le détecteur allume ce thème sur le meilleur coup. */
  flagged: number
  /** Positions où la variante moteur prouve ce thème (annonces Bilan éligibles). */
  proved: number
  /** allumé sans preuve : plafond de bruit des annonces. */
  noise: number
}

export type CorpusLabSummary = Record<DiagnosticThemeId, CorpusLabRow> & {
  /** Coups silencieux gagnants selon l'étiquette moteur, et combien le détecteur voit. */
  engineQuietTotal: number
  engineQuietDetected: number
}

const UCI_PATTERN = /^[a-h][1-8][a-h][1-8][qrbn]?$/

/**
 * Étiquette moteur « coup silencieux gagnant », partagée avec les exercices :
 * le meilleur coup est calme (ni prise, ni échec, ni promotion) et sa variante
 * gagne du matériel ou mate. Indépendante des détecteurs géométriques, qui ne
 * voient qu'une fraction de ces coups (mesure labo : 9/103).
 */
export function isQuietWinningMove(fen: string, bestUci: string, bestPv: string[]): boolean {
  return engineQuietLabel(fen, bestUci, bestPv)
}

/** Le meilleur coup est-il un coup silencieux gagnant ? Étiquette indépendante des détecteurs. */
function engineQuietLabel(fen: string, bestUci: string, bestPv: string[]): boolean {
  try {
    const fullmove = Number(fen.trim().split(/\s+/)[5])
    if (!Number.isFinite(fullmove) || fullmove < 5) return false
    const position = new Chess(fen)
    const me = position.turn()
    const move = position.move({ from: bestUci.slice(0, 2), to: bestUci.slice(2, 4), promotion: bestUci[4] })
    if (!move || move.captured || move.promotion) return false
    const after = new Chess(position.fen())
    if (after.isCheck()) return false
    const line = followLine(fen, bestPv, me)
    if (line.mated === me) return false
    return line.mated !== null || line.gain >= 1
  } catch {
    return false
  }
}

export function buildEngineCorpusSample(
  gameIndex: number,
  ply: number,
  fen: string,
  bestUci: string,
  bestPv: string[],
  playedUci?: string,
): EngineCorpusSample | null {
  if (!fen || !bestUci || !Array.isArray(bestPv) || bestPv.length === 0) return null
  if (!UCI_PATTERN.test(bestUci) || bestPv[0] !== bestUci) return null
  if (!bestPv.every((uci) => UCI_PATTERN.test(uci))) return null
  let flagged: DiagnosticThemeId[]
  try {
    flagged = [...themesCreatedBy(fen, bestUci)]
  } catch {
    return null
  }
  const proved = flagged.filter((theme) => motifProven(fen, bestPv, 0, theme))
  return {
    sampleId: `${gameIndex}-${ply}`,
    gameIndex,
    ply,
    fen,
    bestUci,
    bestPv,
    playedUci,
    flagged,
    proved,
    engineQuiet: engineQuietLabel(fen, bestUci, bestPv),
  }
}

/** Construit le corpus depuis des parties analysées ; une position identique (FEN + coup) ne compte qu'une fois. */
export async function buildEngineCorpus(
  games: CorpusGameInput[],
  onProgress?: (done: number, total: number) => void,
): Promise<EngineCorpusManifest> {
  const seen = new Set<string>()
  const samples: EngineCorpusSample[] = []
  for (let gameIndex = 0; gameIndex < games.length; gameIndex += 1) {
    const moves = games[gameIndex]?.moves ?? []
    for (const move of moves) {
      if (!move?.fen || !move.bestUci || !move.bestPv) continue
      const key = `${move.fen}|${move.bestUci}`
      if (seen.has(key)) continue
      seen.add(key)
      const sample = buildEngineCorpusSample(
        gameIndex,
        move.ply ?? samples.length,
        move.fen,
        move.bestUci,
        move.bestPv,
        move.playedUci,
      )
      if (sample) samples.push(sample)
    }
    // Laisse respirer l'interface entre deux parties.
    await new Promise((resolve) => setTimeout(resolve, 0))
    onProgress?.(gameIndex + 1, games.length)
  }
  return {
    schemaVersion: 1,
    createdAt: new Date().toISOString(),
    source: 'analyzed-games-engine-pv',
    samples,
  }
}

export function summarizeEngineCorpus(samples: EngineCorpusSample[]): CorpusLabSummary {
  const rows = {} as CorpusLabSummary
  for (const theme of ['fork', 'pin', 'skewer', 'discovered-attack', 'double-check', 'promotion', 'trapped-piece', 'quiet-move', 'attraction', 'deflection'] as DiagnosticThemeId[]) {
    rows[theme] = { flagged: 0, proved: 0, noise: 0 }
  }
  let engineQuietTotal = 0
  let engineQuietDetected = 0
  for (const sample of samples) {
    for (const theme of sample.flagged) {
      const row = rows[theme]
      if (!row) continue
      row.flagged += 1
      if (sample.proved.includes(theme)) row.proved += 1
      else row.noise += 1
    }
    if (sample.engineQuiet) {
      engineQuietTotal += 1
      if (sample.flagged.includes('quiet-move')) engineQuietDetected += 1
    }
  }
  rows.engineQuietTotal = engineQuietTotal
  rows.engineQuietDetected = engineQuietDetected
  return rows
}

/** Rejoue un export du labo maison et recalcule le résumé, sans toucher aux parties. */
export function replayEngineCorpus(parsed: unknown): EngineCorpusManifest {
  const manifest = parsed as EngineCorpusManifest
  if (!manifest || manifest.schemaVersion !== 1 || manifest.source !== 'analyzed-games-engine-pv' || !Array.isArray(manifest.samples)) {
    throw new Error('format')
  }
  return manifest
}

/** Utile aux tests : vérifie qu'un coup est rejouable depuis une position. */
export function isPlayableUci(fen: string, uci: string): boolean {
  return Boolean(playUci(fen, uci))
}
