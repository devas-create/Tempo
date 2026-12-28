import { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import { createHashRouter, RouterProvider } from 'react-router-dom'
import { SettingsProvider } from './SettingsProvider'
import { initStorage } from './data/storage'
import { Layout } from './components/Layout'
import { Home } from './pages/Home'
import './index.css'

// Each page is loaded on demand so the initial bundle stays small.
const Import = lazy(() => import('./pages/Import').then((m) => ({ default: m.Import })))
const Bilan = lazy(() => import('./pages/Bilan').then((m) => ({ default: m.Bilan })))
const Stats = lazy(() => import('./pages/Stats').then((m) => ({ default: m.Stats })))
const Parties = lazy(() => import('./pages/Parties').then((m) => ({ default: m.Parties })))
const Play = lazy(() => import('./pages/Play').then((m) => ({ default: m.Play })))
const Exercices = lazy(() => import('./pages/Exercices').then((m) => ({ default: m.Exercices })))
const Puzzles = lazy(() => import('./pages/Puzzles').then((m) => ({ default: m.Puzzles })))
const Openings = lazy(() => import('./pages/Openings').then((m) => ({ default: m.Openings })))
const Concepts = lazy(() => import('./pages/Concepts').then((m) => ({ default: m.Concepts })))
const Concept = lazy(() => import('./pages/Concept').then((m) => ({ default: m.Concept })))
const Analyse = lazy(() => import('./pages/Analyse').then((m) => ({ default: m.Analyse })))
const Reliability = lazy(() => import('./pages/Reliability').then((m) => ({ default: m.Reliability })))
const EndgameFieldReview = lazy(() => import('./pages/EndgameFieldReview').then((m) => ({ default: m.EndgameFieldReview })))
const TacticalFieldReview = lazy(() => import('./pages/TacticalFieldReview').then((m) => ({ default: m.TacticalFieldReview })))
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })))
const StatisticsGuide = lazy(() => import('./pages/StatisticsGuide').then((m) => ({ default: m.StatisticsGuide })))

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((error: unknown) => {
      // L'app reste utilisable sans service worker (cache indisponible).
      console.warn('Service worker registration failed:', error)
    })
  })
}

const router = createHashRouter([
  {
    element: <Layout />,
    children: [
      { path: '/', element: <Home /> },
      { path: '/import', element: <Import /> },
      { path: '/bilan', element: <Bilan /> },
      { path: '/stats', element: <Stats /> },
      { path: '/statistiques', element: <StatisticsGuide /> },
      { path: '/parties', element: <Parties /> },
      { path: '/jouer', element: <Play /> },
      { path: '/parties/:id', element: <Analyse /> },
      { path: '/exercices', element: <Exercices /> },
      { path: '/puzzles', element: <Puzzles /> },
      { path: '/concepts', element: <Concepts /> },
      { path: '/concepts/:slug', element: <Concept /> },
      { path: '/ouvertures', element: <Openings /> },
      { path: '/fiabilite', element: <Reliability /> },
      { path: '/fiabilite-finales', element: <EndgameFieldReview /> },
      { path: '/fiabilite-tactique', element: <TacticalFieldReview /> },
      { path: '/reglages', element: <SettingsPage /> },
    ],
  },
])

// Les données (parties, progression) sont chargées une fois avant l'affichage : les pages les lisent ensuite sans attendre.
initStorage().then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <SettingsProvider>
        <Suspense fallback={<div style={{ padding: 24 }}>Chargement…</div>}>
          <RouterProvider router={router} />
        </Suspense>
      </SettingsProvider>
    </StrictMode>,
  )
})
