import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useSettings } from '../SettingsProvider'
import { fetchRecentGames } from '../chess/chesscom'
import { StockfishEngine } from '../engine/stockfish'
import { getBackgroundState, startRefine } from '../analysis/backgroundAnalysis'
import { analyzeGame } from '../analysis/analyze'
import { loadGames, saveGamesAndWait, type AnalyzedGame } from '../data/games'
import { AUTO_REFRESH_MAX_GAMES, markAutoChecked, shouldAutoRefresh } from '../data/autoRefresh'

/** Une seule tentative par ouverture de l'app, quel que soit le nombre de pages visitées. */
let ranThisSession = false

export function AutoRefresh() {
  const { s, t } = useSettings()
  const location = useLocation()
  const [newCount, setNewCount] = useState(0)

  useEffect(() => {
    // Import et Stats téléchargent déjà les archives : pas de requêtes Chess.com en parallèle.
    if (ranThisSession || !s.pseudo || ['/import', '/stats'].includes(location.pathname)) return
    if (typeof document !== 'undefined' && document.hidden) return
    ranThisSession = true
    let cancelled = false
    let engine: StockfishEngine | null = null

    void (async () => {
      const background = getBackgroundState()
      if ((background.status === 'running' && background.phase === 'analyze') || !shouldAutoRefresh()) return
      // Le horodatage est posé avant la recherche : un échec réseau ne doit pas relancer
      // une vérification à chaque changement de page.
      await markAutoChecked()
      try {
        // Toutes les cadences : la mise à jour auto ne se limite pas aux rapides.
        const recent = await fetchRecentGames(s.pseudo, 15, ['rapid', 'blitz', 'bullet'], { maxMonths: 3 })
        if (cancelled) return
        const known = new Set(loadGames().map((game) => game.id))
        const fresh = recent.filter((game) => !known.has(game.url)).slice(0, AUTO_REFRESH_MAX_GAMES)
        if (fresh.length === 0) return
        engine = new StockfishEngine()
        await engine.init()
        if (cancelled) return
        const analyzed: AnalyzedGame[] = []
        for (const game of fresh) {
          if (cancelled) return
          const myColor = game.white.username.trim().toLowerCase() === s.pseudo.trim().toLowerCase() ? 'white' : 'black'
          try {
            analyzed.push(await analyzeGame(engine, game, myColor, () => {}))
          } catch {
            // Une partie illisible ne doit pas bloquer les suivantes ; le moteur est relancé au cas où.
            engine.terminate()
            if (cancelled) return
            engine = new StockfishEngine()
            // Si le moteur ne repart pas, on garde au moins les parties déjà analysées.
            try {
              await engine.init()
            } catch {
              break
            }
          }
        }
        if (cancelled || analyzed.length === 0) return
        await saveGamesAndWait(analyzed)
        if (!cancelled) setNewCount(analyzed.length)
        void startRefine()
      } catch {
        // Réseau absent, pseudo inconnu : la mise à jour auto reste invisible.
      } finally {
        engine?.terminate()
      }
    })()

    return () => {
      cancelled = true
      engine?.terminate()
      engine = null
    }
  }, [s.pseudo, location.pathname])

  if (newCount === 0) return null
  return (
    <div className="auto-refresh-toast" role="status">
      <span>{t('home.autoRefresh').replace('{n}', String(newCount))}</span>
      <Link to="/parties" className="btn ghost" style={{ padding: '6px 12px', fontSize: 14 }}>
        {t('nav.games')}
      </Link>
    </div>
  )
}
