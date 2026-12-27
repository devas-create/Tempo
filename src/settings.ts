import type { Lang } from './i18n'

export type Theme = 'auto' | 'light' | 'dark'
export type Tone = 'kind' | 'direct' | 'tech' | 'friend'
export type BoardTheme = 'tempo' | 'classic' | 'walnut' | 'wood' | 'violet' | 'slate' | 'onyx'

export interface BoardColors {
  light: string
  dark: string
  /** Force du grain de bois dessiné sur les cases (0 ou absent = case unie). */
  grain?: number
}

export const boardThemes: Record<BoardTheme, BoardColors> = {
  // Contraste entre cases ~3,4:1 (avant ~2,5:1) ; pièces noires et blanches restent lisibles (≥ 4:1) sur les cases foncées.
  tempo: { light: '#E3EEF0', dark: '#4F8793' },
  classic: { light: '#EBECD0', dark: '#739552' },
  walnut: { light: '#EFD9B2', dark: '#B88A5E', grain: 0.8 },
  wood: { light: '#EBD2A2', dark: '#B48552', grain: 1.1 },
  violet: { light: '#EFEFF2', dark: '#8476BA' },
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
  /** Consultation en ligne optionnelle des tablebases de finales (défaut : désactivé, local-first). */
  tablebaseOnline: boolean
}

export const defaultSettings: Settings = {
  lang: (navigator.language || 'fr').startsWith('fr') ? 'fr' : 'en',
  theme: 'auto',
  tone: 'kind',
  target: 1800,
  pseudo: '',
  board: 'tempo',
  tablebaseOnline: false,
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
