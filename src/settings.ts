import type { Lang } from './i18n'

export type Theme = 'auto' | 'light' | 'dark'
export type Tone = 'kind' | 'direct' | 'tech' | 'friend'

export interface Settings {
  lang: Lang
  theme: Theme
  tone: Tone
  target: number
  pseudo: string
}

export const defaultSettings: Settings = {
  lang: (navigator.language || 'fr').startsWith('fr') ? 'fr' : 'en',
  theme: 'auto',
  tone: 'kind',
  target: 1800,
  pseudo: '',
}

const STORAGE_KEY = 'tempo.settings'

export function loadSettings(): Settings {
  try {
    return {
      ...defaultSettings,
      ...JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}'),
    }
  } catch {
    return defaultSettings
  }
}

export function saveSettings(next: Settings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    // storage unavailable (private mode): settings stay in memory
  }
}
