/** Chances de gain (0–100) à partir d'une évaluation en centipions, du point de vue de celui qui joue. */
export function winPercent(cp: number): number {
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1)
}
