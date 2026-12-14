import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createHashRouter, RouterProvider } from 'react-router-dom'
import { SettingsProvider } from './SettingsProvider'
import { Layout } from './components/Layout'
import { Home } from './pages/Home'
import { Import } from './pages/Import'
import { Bilan } from './pages/Bilan'
import { Parties } from './pages/Parties'
import { Exercices } from './pages/Exercices'
import { Concepts } from './pages/Concepts'
import { Concept } from './pages/Concept'
import { Analyse } from './pages/Analyse'
import { SettingsPage } from './pages/SettingsPage'
import './index.css'

const router = createHashRouter([
  {
    element: <Layout />,
    children: [
      { path: '/', element: <Home /> },
      { path: '/import', element: <Import /> },
      { path: '/bilan', element: <Bilan /> },
      { path: '/parties', element: <Parties /> },
      { path: '/parties/:id', element: <Analyse /> },
      { path: '/exercices', element: <Exercices /> },
      { path: '/concepts', element: <Concepts /> },
      { path: '/concepts/:slug', element: <Concept /> },
      { path: '/reglages', element: <SettingsPage /> },
    ],
  },
])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SettingsProvider>
      <RouterProvider router={router} />
    </SettingsProvider>
  </StrictMode>,
)
