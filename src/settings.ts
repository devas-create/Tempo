import type { Lang } from './i18n'

export type Theme = 'auto' | 'light' | 'dark'
export type Tone = 'kind' | 'direct' | 'tech' | 'friend'
export type BoardTheme = 'tempo' | 'classic' | 'walnut' | 'slate' | 'onyx'

export interface BoardColors {
  light: string
  dark: string
}

export const boardThemes: Record<BoardTheme, BoardColors> = {
  tempo: { light: '#DCE8EA', dark: '#6A9AA5' },
  classic: { light: '#EBECD0', dark: '#739552' },
  walnut: { light: '#F0D9B5', dark: '#B58863' },
  slate: { light: '#D9E0E6', dark: '#7B93A6' },
  onyx: { light: '#B8C0CA', dark: '#5F6B78' },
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
  board: 'tempo',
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
