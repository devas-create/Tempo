import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { translate, type Lang, type MsgKey } from './i18n'
import { defaultSettings, loadSettings, saveSettings, type Settings, type Theme, type Tone } from './settings'

interface SettingsContextValue {
  s: Settings
  set: (patch: Partial<Settings>) => void
  t: (key: MsgKey) => string
  themeClass: string
}

const SettingsContext = createContext<SettingsContextValue | null>(null)

export function useSettings(): SettingsContextValue {
  const ctx = useContext(SettingsContext)
  if (!ctx) throw new Error('useSettings must be used within SettingsProvider')
  return ctx
}

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [s, setS] = useState<Settings>(loadSettings)
  const [systemDark, setSystemDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches)

  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => setSystemDark(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  const set = (patch: Partial<Settings>) => {
    setS((prev) => {
      const next = { ...prev, ...patch }
      saveSettings(next)
      return next
    })
  }

  const themeClass = 't-' + (s.theme === 'auto' ? (systemDark ? 'dark' : 'light') : (s.theme as Exclude<Theme, 'auto'>))

  useEffect(() => {
    document.documentElement.lang = s.lang
    document.body.className = themeClass
  }, [s.lang, themeClass])

  const t = (key: MsgKey) => translate(s.lang as Lang, key)

  return <SettingsContext.Provider value={{ s, set, t, themeClass }}>{children}</SettingsContext.Provider>
}

export type { Theme, Tone }
export { defaultSettings }
