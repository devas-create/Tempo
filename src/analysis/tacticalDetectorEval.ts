import { themesCreatedBy, type DiagnosticThemeId } from './skillDiagnostics'

/**
 * Harnais d'évaluation synthétique des détecteurs tactiques.
 *
 * Garde-fous : les fixtures sont construites à la main et ne prétendent pas
 * mesurer la performance terrain des détecteurs. Les métriques valident le
 * calcul (TP/FP/FN/TN, précision, rappel, F1) sur des cas connus, comme pour
 * les métriques de finales de tours. Une évaluation terrain honnête demande
 * un corpus représentatif adjudicé indépendamment.
 */

export interface TacticalEvalFixture {
  id: string
  fen: string
  uci: string
  /** Thèmes que le coup crée réellement (étiquette synthétique connue). */
  expected: DiagnosticThemeId[]
}

export interface ThemeEvalMetrics {
  theme: DiagnosticThemeId
  tp: number
  fp: number
  fn: number
  tn: number
  /** tp / (tp + fp), null si aucun positif prédit. */
  precision: number | null
  /** tp / (tp + fn), null si aucun positif attendu. */
  recall: number | null
  /** Moyenne harmonique précision/rappel, null si l'un des deux est null ou nul. */
  f1: number | null
  /** Nombre de fixtures évaluées pour ce theme. */
  coverage: number
}

function ratio(numerator: number, denominator: number): number | null {
  return denominator === 0 ? null : numerator / denominator
}

/** Calcule les métriques d'un theme à partir de ses compteurs. */
export function summarizeCounts(
  theme: DiagnosticThemeId,
  counts: { tp: number; fp: number; fn: number; tn: number; coverage: number },
): ThemeEvalMetrics {
  const { tp, fp, fn, tn, coverage } = counts
  const precision = ratio(tp, tp + fp)
  const recall = ratio(tp, tp + fn)
  const f1 = precision === null || recall === null || precision + recall === 0
    ? null
    : (2 * precision * recall) / (precision + recall)
  return { theme, tp, fp, fn, tn, precision, recall, f1, coverage }
}

export function evaluateTacticalDetectors(
  fixtures: TacticalEvalFixture[],
  themes: DiagnosticThemeId[],
): ThemeEvalMetrics[] {
  return themes.map((theme) => {
    let tp = 0
    let fp = 0
    let fn = 0
    let tn = 0
    for (const fixture of fixtures) {
      const predicted = themesCreatedBy(fixture.fen, fixture.uci).has(theme)
      const expected = fixture.expected.includes(theme)
      if (predicted && expected) tp += 1
      else if (predicted && !expected) fp += 1
      else if (!predicted && expected) fn += 1
      else tn += 1
    }
    return summarizeCounts(theme, { tp, fp, fn, tn, coverage: fixtures.length })
  })
}
