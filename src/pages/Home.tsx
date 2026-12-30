import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useNavigate } from 'react-router-dom'
import { useSettings } from '../SettingsProvider'
import { Board, type Arrow } from '../components/Board'
import type { MsgKey } from '../i18n'

const DEMO_FEN = '4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 0 17'
const DEMO_ARROWS: Arrow[] = [{ from: 'b3', to: 'b8', color: 'good' }]

const howSteps: { t: MsgKey; d: MsgKey }[] = [
  { t: 'home.how.s1t', d: 'home.how.s1d' },
  { t: 'home.how.s2t', d: 'home.how.s2d' },
  { t: 'home.how.s3t', d: 'home.how.s3d' },
]

const demoBars = [
  { label: 'domain.tactics' as MsgKey, pct: 38, color: 'var(--bad)' },
  { label: 'domain.endgame' as MsgKey, pct: 66, color: 'var(--warn)' },
  { label: 'domain.opening' as MsgKey, pct: 78, color: 'var(--good)' },
]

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
            <li>✓ {t('home.b5')}</li>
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

      <section id="how" style={{ borderTop: '1px solid var(--line)', padding: '72px 0', display: 'flex', flexDirection: 'column', gap: 36 }}>
        <h2 style={{ fontSize: 'clamp(26px,4vw,36px)', lineHeight: 1.15, maxWidth: 640, textWrap: 'balance', margin: 0 }}>
          {t('home.how.title')}
        </h2>
        <div className="grid3">
          {howSteps.map((step, i) => (
            <div key={step.t} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <span className="overline" style={{ fontSize: 14 }}>{i + 1}</span>
              <h3 style={{ fontSize: 20 }}>{t(step.t)}</h3>
              <p className="muted" style={{ margin: 0 }}>{t(step.d)}</p>
            </div>
          ))}
        </div>
      </section>

      <section style={{ borderTop: '1px solid var(--line)', borderBottom: '1px solid var(--line)', padding: '72px 0', display: 'flex', flexDirection: 'column', gap: 36 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, maxWidth: 640 }}>
          <h2 style={{ fontSize: 'clamp(26px,4vw,36px)', lineHeight: 1.15, textWrap: 'balance', margin: 0 }}>
            {t('home.inside.title')}
          </h2>
          <p className="muted" style={{ margin: 0, fontSize: 17 }}>{t('home.inside.sub')}</p>
        </div>
        <div className="grid3">
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', alignItems: 'flex-end', height: 100 }}>
              <svg viewBox="0 0 200 60" preserveAspectRatio="none" style={{ width: '100%', height: 80 }} aria-hidden="true">
                <path d="M0 46 L25 42 L50 44 L75 36 L100 30 L125 32 L150 22 L175 16 L200 10" fill="none" stroke="var(--accent)" strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
                <circle cx="200" cy="10" r="4" fill="var(--accent)" />
              </svg>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <h3 style={{ fontSize: 19 }}>{t('home.inside.f1t')}</h3>
              <p className="muted" style={{ margin: 0, fontSize: 15 }}>{t('home.inside.f1d')}</p>
            </div>
          </div>
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, height: 100, justifyContent: 'center' }}>
              {demoBars.map((b) => (
                <div key={b.label} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 12, color: 'var(--muted)' }}>
                  <span style={{ width: 84 }}>{t(b.label)}</span>
                  <div style={{ flex: 1, height: 8, borderRadius: 99, background: 'var(--raised)', overflow: 'hidden' }}>
                    <div style={{ width: `${b.pct}%`, height: '100%', background: b.color }} />
                  </div>
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <h3 style={{ fontSize: 19 }}>{t('home.inside.f2t')}</h3>
              <p className="muted" style={{ margin: 0, fontSize: 15 }}>{t('home.inside.f2d')}</p>
            </div>
          </div>
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, height: 100, justifyContent: 'center' }}>
              {(['home.inside.c1', 'home.inside.c2', 'home.inside.c3'] as MsgKey[]).map((k) => (
                <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13 }}>
                  <span style={{ width: 18, height: 18, borderRadius: 5, border: '2px solid var(--accent)', flex: 'none' }} />
                  {t(k)}
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <h3 style={{ fontSize: 19 }}>{t('home.inside.f3t')}</h3>
              <p className="muted" style={{ margin: 0, fontSize: 15 }}>{t('home.inside.f3d')}</p>
            </div>
          </div>
        </div>
      </section>

      <section style={{ padding: '96px 0', display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 24 }}>
        <h2 style={{ fontSize: 'clamp(30px,5vw,44px)', lineHeight: 1.1, maxWidth: 700, textWrap: 'balance', margin: 0 }}>
          {t('home.cta2.title')}
        </h2>
        <p className="muted" style={{ margin: 0, fontSize: 18, maxWidth: 560 }}>{t('home.cta2.sub')}</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
          <Link className="btn" to="/import">{t('home.cta')}</Link>
          <Link className="btn ghost" to="/bilan">{t('home.cta2.demo')}</Link>
        </div>
      </section>

      <footer style={{ borderTop: '1px solid var(--line)', padding: '24px 0 0', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12, fontSize: 13, color: 'var(--muted)' }}>
        <span>{t('footer.left')}</span>
        <span>{t('footer.right')}</span>
      </footer>
    </main>
  )
}
