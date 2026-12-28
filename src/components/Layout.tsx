import { useEffect } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { interruptRefine, startRefine } from '../analysis/backgroundAnalysis'
import { useSettings } from '../SettingsProvider'
import { Logo } from './Logo'
import { AutoRefresh } from './AutoRefresh'

const NAV_ICONS: Record<string, React.ReactNode> = {
  '/jouer': (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 4h12v16H6z" /><path d="M9 8h6M9 12h6M9 16h3" />
    </svg>
  ),
  '/bilan': (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 20h16" />
      <path d="M7 16v-5" />
      <path d="M12 16V7" />
      <path d="M17 16v-8" />
    </svg>
  ),
  '/parties': (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="4" y="5" width="16" height="14" rx="2" />
      <path d="M4 10h16" />
      <path d="M10 10v9" />
    </svg>
  ),
  '/exercices': (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M13 3 5 13h6l-1 8 8-10h-6l1-8z" />
    </svg>
  ),
  '/concepts': (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 5a2 2 0 0 1 2-2h13v18H6a2 2 0 0 1-2-2V5z" />
      <path d="M8 7h7" />
      <path d="M8 11h7" />
    </svg>
  ),
}

const NAV_ITEMS = [
  { to: '/jouer', key: 'nav.play' },
  { to: '/bilan', key: 'nav.bilan' },
  { to: '/parties', key: 'nav.games' },
  { to: '/exercices', key: 'nav.train' },
  { to: '/concepts', key: 'nav.concepts' },
] as const

export function Layout() {
  const { pathname } = useLocation()
  // L'affinage des analyses tourne seul, sauf là où le moteur sert déjà au joueur.
  useEffect(() => {
    if (pathname === '/import' || pathname === '/jouer') interruptRefine()
    else void startRefine()
  }, [pathname])
  const { s, set, t, themeClass } = useSettings()
  const navClass = ({ isActive }: { isActive: boolean }) => (isActive ? 'active' : '')

  return (
    <div className={'app ' + themeClass}>
      <header className="topbar">
        <div className="topbar-in">
          <div className="left">
            <Link to="/" className="brand">
              <Logo />
              <span>Tempo</span>
            </Link>
            <nav className="nav">
              <NavLink to="/jouer" className={navClass}>
                {t('nav.play')}
              </NavLink>
              <NavLink to="/bilan" className={navClass}>
                {t('nav.bilan')}
              </NavLink>
              <NavLink to="/stats" className={navClass}>
                {t('nav.stats')}
              </NavLink>
              <NavLink to="/parties" className={navClass}>
                {t('nav.games')}
              </NavLink>
              <NavLink to="/exercices" className={navClass}>
                {t('nav.train')}
              </NavLink>
              <NavLink to="/concepts" className={navClass}>
                {t('nav.concepts')}
              </NavLink>
              <NavLink to="/ouvertures" className={navClass}>
                {t('nav.openings')}
              </NavLink>
            </nav>
          </div>
          <div className="right">
            <span className="seg">
              {(['fr', 'en'] as const).map((lang) => (
                <button
                  key={lang}
                  aria-pressed={s.lang === lang}
                  onClick={() => set({ lang })}
                >
                  {lang.toUpperCase()}
                </button>
              ))}
            </span>
            <Link to="/reglages" className="avatar" aria-label="Réglages">
              {(s.pseudo || 'T')[0].toUpperCase()}
            </Link>
          </div>
        </div>
      </header>
      <Outlet />
      <AutoRefresh />
      <nav className="bottom-nav" aria-label="Navigation principale">
        {NAV_ITEMS.map((item) => (
          <NavLink key={item.to} to={item.to} className={navClass}>
            {NAV_ICONS[item.to]}
            <span>{t(item.key)}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
