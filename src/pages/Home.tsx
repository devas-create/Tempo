import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useSettings } from '../SettingsProvider'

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
      <h1>{t('home.h1')}</h1>
      <p className="muted" style={{ maxWidth: 620, fontSize: 18, margin: 0 }}>
        {t('home.sub')}
      </p>
      <form onSubmit={onSubmit} className="row" style={{ gap: 12 }}>
        <input
          type="text"
          id="pseudo"
          value={pseudo}
          onChange={(e) => setPseudo(e.target.value)}
          placeholder={t('home.pseudo')}
          aria-label={t('home.pseudo')}
          style={{ flex: '1 1 260px', maxWidth: 360 }}
        />
        <button className="btn" type="submit">
          {t('home.cta')}
        </button>
      </form>
      <div className="row muted" style={{ gap: 24, fontSize: 15 }}>
        <span>✓ {t('home.b1')}</span>
        <span>✓ {t('home.b2')}</span>
        <span>✓ {t('home.b3')}</span>
      </div>
    </main>
  )
}
