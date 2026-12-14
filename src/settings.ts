import type { Lang } from './i18n'

export type Theme = 'auto' | 'light' | 'dark'
export type Tone = 'kind' | 'direct' | 'tech' | 'friend'
export type BoardTheme = 'classic' | 'emerald' | 'walnut' | 'slate'

export interface BoardColors {
  light: string
  dark: string
}

export const boardThemes: Record<BoardTheme, BoardColors> = {
  classic: { light: '#E4E9EE', dark: '#6F8EA6' },
  emerald: { light: '#EBECD0', dark: '#739552' },
  walnut: { light: '#F0D9B5', dark: '#B58863' },
  slate: { light: '#D5DDE5', dark: '#4A6A8A' },
}

export interface Settings {
  lang: Lang
  theme: Theme
  tone: Tone
  target: number
  pseudo: string
  board: BoardTheme
}

export const defaultSettings: Settings = {
  lang: (navigator.language || 'fr').startsWith('fr') ? 'fr' : 'en',
  theme: 'auto',
  tone: 'kind',
  target: 1800,
  pseudo: '',
  board: 'classic',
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
