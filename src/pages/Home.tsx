import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useSettings } from '../SettingsProvider'
import { Board, type Arrow } from '../components/Board'

const DEMO_FEN = '4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 0 17'
const DEMO_ARROWS: Arrow[] = [{ from: 'b3', to: 'b8', color: 'good' }]

export function Home() {
  const { s, set, t } = useSettings()
  const navigate = useNavigate()
  const [pseudo, setPseudo] = useState(s.pseudo)

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!pseudo.trim()) return
    set({ pseudo: pseudo.trim() })
    navigate('/import')
  }

  return (
    <main className="page hero">
      <div className="hero-split">
        <div className="hero-left">
          <h1>{t('home.h1')}</h1>
          <p className="muted" style={{ margin: 0, fontSize: 17, maxWidth: 560 }}>
            {t('home.sub')}
          </p>
          <div className="hero-form" style={{ maxWidth: 540 }}>
            <label htmlFor="pseudo" className="hero-label">
              {t('home.pseudo')}
            </label>
            <form onSubmit={onSubmit} className="hero-form-row">
              <input
                type="text"
                id="pseudo"
                value={pseudo}
                onChange={(e) => setPseudo(e.target.value)}
                placeholder="ton_pseudo"
                autoComplete="off"
                aria-label={t('home.pseudo')}
              />
              <button className="btn" type="submit">
                {t('home.cta')}
              </button>
            </form>
          </div>
          <ul className="hero-bullets">
            <li>✓ {t('home.b2')}</li>
            <li>✓ {t('home.b1')}</li>
            <li>✓ {t('home.b3')}</li>
            <li>✓ {t('home.b4')}</li>
          </ul>
        </div>
        <div className="demo-card card">
          <Board fen={DEMO_FEN} arrows={DEMO_ARROWS} />
          <div className="demo-caption">
            <div className="demo-row">
              <span className="demo-badge">{t('home.demo.badge')}</span>
              <span className="mono strong">{t('home.demo.move')}</span>
              <span className="muted" style={{ fontSize: 14 }}>
                {t('home.demo.detail')}
              </span>
            </div>
            <p style={{ margin: 0, fontSize: 15 }}>{t('home.demo.text')}</p>
          </div>
        </div>
      </div>
    </main>
  )
}
