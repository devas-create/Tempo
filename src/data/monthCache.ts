import type { ChessComGame } from '../chess/chesscom'

/**
 * Cache des archives mensuelles Chess.com, dans une base IndexedDB à part : `storage.ts`
 * charge tout en mémoire au démarrage, ce qui ne convient pas à un historique complet.
 * Le cache est facultatif : toute panne IndexedDB revient à retélécharger.
 */
export interface MonthRecord {
  url: string
  fetchedAt: number
  games: ChessComGame[]
}

export interface MonthCache {
  get(url: string): Promise<MonthRecord | undefined>
  put(record: MonthRecord): Promise<void>
  clear(): Promise<void>
}

const DB_NAME = 'tempo-archive'
const STORE = 'months'
/** L'API publique peut avoir jusqu'à 24 h de retard : on laisse deux jours de marge. */
const SETTLE_DELAY = 2 * 24 * 60 * 60 * 1000

/** Un mois téléchargé bien après sa fin ne changera plus. */
export function isMonthSettled(url: string, fetchedAt: number): boolean {
  const match = url.match(/\/(\d{4})\/(\d{2})$/)
  if (!match) return false
  // Date.UTC compte les mois depuis 0 : le numéro du mois désigne donc le 1er du mois suivant.
  return fetchedAt >= Date.UTC(Number(match[1]), Number(match[2]), 1) + SETTLE_DELAY
}

async function transaction<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open(DB_NAME, 1)
    open.onupgradeneeded = () => { open.result.createObjectStore(STORE, { keyPath: 'url' }) }
    open.onsuccess = () => resolve(open.result)
    open.onerror = () => reject(open.error)
    open.onblocked = () => reject(new Error('IndexedDB blocked'))
  })
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode)
      const request = run(tx.objectStore(STORE))
      tx.oncomplete = () => resolve(request.result)
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}

export const monthCache: MonthCache = {
  async get(url) {
    try {
      return await transaction<MonthRecord | undefined>('readonly', (store) => store.get(url))
    } catch {
      return undefined
    }
  },
  async put(record) {
    try {
      await transaction('readwrite', (store) => store.put(record))
    } catch {
      // Stockage plein ou indisponible : le mois sera simplement retéléchargé.
    }
  },
  /** Contrairement aux lectures, un échec d'effacement doit être signalé. */
  async clear() {
    if (typeof indexedDB === 'undefined') return
    await transaction('readwrite', (store) => store.clear())
  },
}
