import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createHashRouter, RouterProvider } from 'react-router-dom'
import { SettingsProvider } from './SettingsProvider'
import { initStorage } from './data/storage'
import { Layout } from './components/Layout'
import { Home } from './pages/Home'
import { Import } from './pages/Import'
import { Bilan } from './pages/Bilan'
import { Parties } from './pages/Parties'
import { Play } from './pages/Play'
import { Exercices } from './pages/Exercices'
import { Puzzles } from './pages/Puzzles'
import { Openings } from './pages/Openings'
import { Concepts } from './pages/Concepts'
import { Concept } from './pages/Concept'
import { Analyse } from './pages/Analyse'
import { Reliability } from './pages/Reliability'
import { SettingsPage } from './pages/SettingsPage'
import { StatisticsGuide } from './pages/StatisticsGuide'
import './index.css'

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // L'app reste utilisable sans service worker (cache indisponible).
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
      { path: '/reglages', element: <SettingsPage /> },
    ],
  },
])

// Les données (parties, progression) sont chargées une fois avant l'affichage : les pages les lisent ensuite sans attendre.
initStorage().then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <SettingsProvider>
        <RouterProvider router={router} />
      </SettingsProvider>
    </StrictMode>,
  )
})
