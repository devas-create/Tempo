import type { Lang } from './i18n'

export type Theme = 'auto' | 'light' | 'dark'
export type Tone = 'kind' | 'direct' | 'tech' | 'friend'
export type BoardTheme = 'classic' | 'walnut' | 'slate' | 'onyx'

export interface BoardColors {
  light: string
  dark: string
}

export const boardThemes: Record<BoardTheme, BoardColors> = {
  classic: { light: '#EEEED2', dark: '#769656' },
  walnut: { light: '#F0D9B5', dark: '#B58863' },
  slate: { light: '#DEE3E6', dark: '#8CA2AD' },
  onyx: { light: '#C5CBD3', dark: '#49525C' },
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
