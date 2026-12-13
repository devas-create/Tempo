import { Link, NavLink, Outlet } from 'react-router-dom'
import { useSettings } from '../SettingsProvider'
import { Logo } from './Logo'

export function Layout() {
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
              <NavLink to="/bilan" className={navClass}>
                {t('nav.bilan')}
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
    </div>
  )
}
