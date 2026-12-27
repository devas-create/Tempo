import { Chess } from 'chess.js'
import { getItem, setItem } from '../data/storage'

/**
 * Tablebases de finales en ligne, optionnelles et avec cache local.
 *
 * Choix de conception (voir docs/TABLEBASE.md) : la consultation de l'API
 * tablebase de Lichess est **opt-in** (`online = false` par défaut). Aucune
 * requête réseau n'est émise tant que l'utilisateur ne l'active pas. Les
 * résultats sont mis en cache local et restent utilisables hors ligne.
 *
 * L'API renvoie `category` et `dtz` du point de vue du camp au trait ; on
 * normalise aussi en point de vue Blancs pour rester cohérent avec les
 * evaluations en centipions stockees.
 */

export const TABLEBASE_CACHE_KEY = 'tempo.tablebase-cache'
export const TABLEBASE_API_URL = 'https://tablebase.lichess.ovh/standard'

export type TablebaseCategory = 'win' | 'draw' | 'loss'

export interface TablebaseResult {
  sideToMove: 'white' | 'black'
  /** Catégorie brute de l'API, du point de vue du camp au trait. */
  category: TablebaseCategory
  /** DTZ brut de l'API (ply), signé du point de vue du camp au trait. */
  dtz: number | null
  /** Résultat avec jeu parfait, normalisé du point de vue des Blancs. */
  whiteCategory: TablebaseCategory
  /** DTZ normalisé du point de vue des Blancs (ply). */
  whiteDtz: number | null
}

type TablebaseCache = Record<string, TablebaseResult>

const CATEGORIES: TablebaseCategory[] = ['win', 'draw', 'loss']

function isValidFen(fen: string): boolean {
  try {
    new Chess(fen)
    return true
  } catch {
    return false
  }
}

function sideToMoveOf(fen: string): 'white' | 'black' {
  return fen.trim().split(/\s+/)[1] === 'b' ? 'black' : 'white'
}

function flip(category: TablebaseCategory): TablebaseCategory {
  if (category === 'win') return 'loss'
  if (category === 'loss') return 'win'
  return 'draw'
}

function normalize(category: TablebaseCategory, dtz: number | null, sideToMove: 'white' | 'black'): TablebaseResult {
  const whiteFirst = sideToMove === 'white'
  return {
    sideToMove,
    category,
    dtz,
    whiteCategory: whiteFirst ? category : flip(category),
    whiteDtz: dtz === null ? null : whiteFirst ? dtz : -dtz,
  }
}

export function isTablebaseResult(value: unknown): value is TablebaseResult {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const item = value as Partial<TablebaseResult>
  const validDtz = (dtz: unknown) => dtz === null || (typeof dtz === 'number' && Number.isFinite(dtz))
  return (item.sideToMove === 'white' || item.sideToMove === 'black')
    && CATEGORIES.includes(item.category as TablebaseCategory)
    && validDtz(item.dtz)
    && CATEGORIES.includes(item.whiteCategory as TablebaseCategory)
    && validDtz(item.whiteDtz)
}

function loadCache(): TablebaseCache {
  const value = getItem<unknown>(TABLEBASE_CACHE_KEY)
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).filter(([, entry]) => isTablebaseResult(entry)),
  ) as TablebaseCache
}

export function getCachedTablebase(fen: string): TablebaseResult | null {
  if (!isValidFen(fen)) return null
  return loadCache()[fen] ?? null
}

/**
 * Retourne le résultat tablebase d'une position.
 * - FEN invalide → null, sans requête.
 * - Résultat en cache → retourne tel quel, même hors ligne.
 * - `online = false` et pas de cache → null, sans requête.
 * - En ligne, en cas d'échec réseau ou de réponse invalide → null.
 */
export async function getTablebase(fen: string, online: boolean): Promise<TablebaseResult | null> {
  if (!isValidFen(fen)) return null
  const cached = getCachedTablebase(fen)
  if (cached) return cached
  if (!online) return null
  try {
    const response = await fetch(`${TABLEBASE_API_URL}?fen=${encodeURIComponent(fen)}`)
    if (!response.ok) return null
    const data: unknown = await response.json()
    if (!data || typeof data !== 'object') return null
    const category = (data as Record<string, unknown>).category
    if (typeof category !== 'string' || !CATEGORIES.includes(category as TablebaseCategory)) return null
    const rawDtz = (data as Record<string, unknown>).dtz
    const dtz = typeof rawDtz === 'number' && Number.isFinite(rawDtz) ? rawDtz : null
    const sideToMove = sideToMoveOf(fen)
    const result = normalize(category as TablebaseCategory, dtz, sideToMove)
    const cache = loadCache()
    cache[fen] = result
    setItem(TABLEBASE_CACHE_KEY, cache)
    return result
  } catch {
    return null
  }
}
