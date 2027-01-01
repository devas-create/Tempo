import { getItem, setItemAndWait } from './storage'
import type { CorpusLabSummary } from '../analysis/corpusLab'
import { DIAGNOSTIC_THEME_IDS } from '../analysis/skillDiagnostics'

/** Une mesure du labo parties réelles, conservée localement pour suivre la progression. */
export interface EngineCorpusRun {
  recordedAt: number
  sampleCount: number
  summary: CorpusLabSummary
}

export const ENGINE_CORPUS_HISTORY_KEY = 'tempo.engine-corpus-runs'
const MAX_RUNS = 50

function isRun(value: unknown): value is EngineCorpusRun {
  if (!value || typeof value !== 'object') return false
  const item = value as Partial<EngineCorpusRun>
  if (typeof item.recordedAt !== 'number' || !Number.isFinite(item.recordedAt)) return false
  if (typeof item.sampleCount !== 'number' || !Number.isFinite(item.sampleCount) || item.sampleCount < 0) return false
  const summary = item.summary
  if (!summary || typeof summary !== 'object') return false
  const rows = summary as Record<string, unknown>
  if (typeof rows.engineQuietTotal !== 'number' || typeof rows.engineQuietDetected !== 'number') return false
  return DIAGNOSTIC_THEME_IDS.every((theme) => {
    const row = rows[theme] as { flagged?: unknown, proved?: unknown, noise?: unknown } | undefined
    return !!row
      && typeof row.flagged === 'number'
      && typeof row.proved === 'number'
      && typeof row.noise === 'number'
  })
}

/** Lit uniquement les mesures valides, triées de la plus ancienne à la plus récente. */
export function loadEngineCorpusRuns(): EngineCorpusRun[] {
  const parsed = getItem<unknown>(ENGINE_CORPUS_HISTORY_KEY)
  if (!Array.isArray(parsed)) return []
  return parsed
    .filter(isRun)
    .sort((a, b) => a.recordedAt - b.recordedAt)
}

/** Enregistre une mesure du labo, sans transmettre les données hors de l'appareil. */
export async function recordEngineCorpusRun(sampleCount: number, summary: CorpusLabSummary): Promise<EngineCorpusRun> {
  const run: EngineCorpusRun = { recordedAt: Date.now(), sampleCount, summary }
  const runs = loadEngineCorpusRuns()
  const last = runs[runs.length - 1]
  // Deux mesures strictement identiques et rapprochées ne sont pas une progression : on garde la plus récente.
  if (last && run.recordedAt - last.recordedAt < 60 * 1000 && JSON.stringify(last.summary) === JSON.stringify(summary)) {
    return last
  }
  await setItemAndWait(ENGINE_CORPUS_HISTORY_KEY, [...runs, run].slice(-MAX_RUNS))
  return run
}

/**
 * Mesure précédant celle enregistrée en dernier : la base de comparaison
 * pour les deltas par thème. Null s'il n'y a pas (encore) de point de comparaison.
 */
export function previousEngineCorpusRun(runs: EngineCorpusRun[] = loadEngineCorpusRuns()): EngineCorpusRun | null {
  if (runs.length < 2) return null
  return runs[runs.length - 2]
}

export interface CorpusRunDelta {
  flagged: number
  proved: number
  noise: number
}

/** Différence par thème entre deux mesures (actuelle − précédente). */
export function corpusRunDelta(current: CorpusLabSummary, previous: CorpusLabSummary): Record<string, CorpusRunDelta> {
  const out: Record<string, CorpusRunDelta> = {}
  for (const theme of DIAGNOSTIC_THEME_IDS) {
    const a = current[theme]
    const b = previous[theme]
    if (!a || !b) continue
    const delta = { flagged: a.flagged - b.flagged, proved: a.proved - b.proved, noise: a.noise - b.noise }
    if (delta.flagged !== 0 || delta.proved !== 0 || delta.noise !== 0) out[theme] = delta
  }
  return out
}
