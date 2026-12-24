import type { BotGameRecord } from '../data/botGames'

export type BotLevel = 'beginner' | 'casual' | 'club' | 'strong'

/** Elo de référence de chaque bot, aligné sur l'affichage de l'écran Jouer. */
export const BOT_LEVEL_ELO: Record<BotLevel, number> = {
  beginner: 800,
  casual: 1200,
  club: 1600,
  strong: 2000,
}

/**
 * Choisit le défaut à faire travailler par le bot adaptatif.
 * On cycle sur les trois défauts les plus sévères : celui que le joueur a le moins
 * entraîné (parties avec ce focus, tous bots confondus) est choisi en premier.
 * Le même défaut n'est donc pas martelé partie après partie, et les défauts moins
 * sévères mais jamais travaillés finissent par sortir.
 */
export function pickAutoTheme<Theme extends string>(
  weaknesses: Theme[],
  history: Array<{ focus?: string }>,
): Theme | null {
  if (weaknesses.length === 0) return null
  const trained = new Map<string, number>()
  for (const game of history) {
    if (!game.focus) continue
    trained.set(game.focus, (trained.get(game.focus) ?? 0) + 1)
  }
  let best: Theme | null = null
  let bestCount = Number.POSITIVE_INFINITY
  for (const theme of weaknesses.slice(0, 3)) {
    const count = trained.get(theme) ?? 0
    if (count < bestCount) {
      best = theme
      bestCount = count
    }
  }
  return best
}

/**
 * Niveau de bot conseillé. Avec une estimation du niveau réel (parties, problèmes,
 * bots), le bot proposé est le plus proche de cette estimation, puis ajusté d'un
 * cran si les dernières parties à ce niveau ont été gagnées. Sans estimation, on
 * garde la règle historique basée sur les résultats contre chaque bot.
 */
export function suggestBotLevel(estimate: number | null, history: BotGameRecord[]): BotLevel {
  const order: BotLevel[] = ['beginner', 'casual', 'club', 'strong']

  if (estimate === null || !Number.isFinite(estimate)) {
    let recommended: BotLevel = 'beginner'
    for (let i = 0; i < order.length; i += 1) {
      const levelGames = history.filter((item) => item.difficulty === order[i])
      const wins = levelGames.filter((item) => item.result === 'win').length
      if (levelGames.length >= 2 && wins / levelGames.length >= 0.5) {
        recommended = order[Math.min(i + 1, order.length - 1)]
      }
    }
    return recommended
  }

  let level = order.reduce((best, candidate) =>
    Math.abs(BOT_LEVEL_ELO[candidate] - estimate) < Math.abs(BOT_LEVEL_ELO[best] - estimate)
      ? candidate
      : best, 'beginner' as BotLevel)
  const recent = history.slice(0, 4).filter((item) => item.difficulty === level)
  const wins = recent.filter((item) => item.result === 'win').length
  if (recent.length >= 2 && wins / recent.length >= 0.5) {
    level = order[Math.min(order.indexOf(level) + 1, order.length - 1)]
  }
  return level
}
