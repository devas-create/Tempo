// Stockage local des données volumineuses (parties analysées, progression d'entraînement).
//
// Principe : tout est chargé une fois au démarrage (`initStorage`) dans un cache mémoire, puis les
// pages lisent de façon synchrone avec `getItem`. Les écritures vont dans le cache immédiatement
// et dans IndexedDB en arrière-plan. Les petits réglages restent dans `localStorage` (voir settings.ts).
//
// Si IndexedDB est indisponible (certains modes privés, navigateurs restreints), on retombe sur
// `localStorage`, comme avant : rien ne casse, la capacité est simplement plus limitée.

const DB_NAME = 'tempo'
const DB_VERSION = 1
const STORE = 'kv'

// Clés qui vivaient dans localStorage avant IndexedDB : migrées au premier lancement.
const LEGACY_KEYS = ['tempo.games', 'tempo.training-progress']

const cache = new Map<string, unknown>()
let db: IDBDatabase | null = null
let ready: Promise<void> | null = null

export interface StorageStatus {
  mode: 'starting' | 'indexeddb' | 'localstorage'
  error: string | null
}

let storageStatus: StorageStatus = { mode: 'starting', error: null }
const statusListeners = new Set<(status: StorageStatus) => void>()

function updateStorageStatus(next: StorageStatus): void {
  storageStatus = next
  statusListeners.forEach((listener) => listener(storageStatus))
}

/** État de persistance local, consultable par l'interface. */
export function getStorageStatus(): StorageStatus {
  return storageStatus
}

/** S'abonne aux changements de disponibilité ou d'erreur du stockage. */
export function subscribeStorageStatus(listener: (status: StorageStatus) => void): () => void {
  statusListeners.add(listener)
  return () => { statusListeners.delete(listener) }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB indisponible'))
      return
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE)
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
    req.onblocked = () => reject(new Error('IndexedDB bloquée'))
  })
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

// On attend la fin de la transaction (et pas seulement de la requête) : c'est là que l'écriture est durable.
function write(run: (store: IDBObjectStore) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!db) {
      reject(new Error('IndexedDB non ouverte'))
      return
    }
    const tx = db.transaction(STORE, 'readwrite')
    run(tx.objectStore(STORE))
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
  })
}

function readLegacy(key: string): unknown {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : undefined
  } catch {
    return undefined
  }
}

function writeLegacy(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

function removeLegacy(key: string): void {
  try {
    localStorage.removeItem(key)
  } catch {
    // ignore
  }
}

/** À appeler une fois avant d'afficher l'app. Ne rejette jamais : au pire, on utilise localStorage. */
export function initStorage(): Promise<void> {
  ready ??= (async () => {
    try {
      db = await openDb()
      const store = db.transaction(STORE, 'readonly').objectStore(STORE)
      const [keys, values] = await Promise.all([request(store.getAllKeys()), request(store.getAll())])
      keys.forEach((key, i) => cache.set(String(key), values[i]))
    } catch {
      db = null
      updateStorageStatus({
        mode: 'localstorage',
        error: 'IndexedDB indisponible : la capacité de stockage est réduite. Exporte régulièrement une sauvegarde.',
      })
    }
    if (db) updateStorageStatus({ mode: 'indexeddb', error: null })

    for (const key of LEGACY_KEYS) {
      if (cache.has(key)) continue
      const legacy = readLegacy(key)
      if (legacy === undefined) continue
      cache.set(key, legacy)
      if (!db) continue // repli localStorage : on laisse la donnée où elle est
      try {
        await write((store) => store.put(legacy, key))
        removeLegacy(key) // seulement une fois la copie confirmée dans IndexedDB
      } catch {
        // La copie a échoué : on garde l'ancienne donnée dans localStorage, rien n'est perdu.
      }
    }
  })()
  return ready
}

export function getItem<T>(key: string): T | undefined {
  return cache.get(key) as T | undefined
}

export function setItem(key: string, value: unknown): void {
  cache.set(key, value)
  if (!db) {
    const persisted = writeLegacy(key, value)
    updateStorageStatus({
      mode: 'localstorage',
      error: persisted ? storageStatus.error : 'Écriture impossible : le stockage local est peut-être plein. Tes changements ne sont pas sauvegardés durablement ; exporte tes données dès que possible.',
    })
    return
  }
  write((store) => store.put(value, key)).then(() => {
    if (storageStatus.error) updateStorageStatus({ mode: 'indexeddb', error: null })
  }).catch(() => {
    updateStorageStatus({
      mode: 'indexeddb',
      error: 'Écriture IndexedDB impossible. Tes changements récents peuvent ne pas être sauvegardés ; libère de l’espace et exporte une sauvegarde dès que possible.',
    })
  })
}

/** Supprime des clés partout et ne modifie le cache qu'après confirmation de la persistance. */
export async function removeItems(keys: string[]): Promise<void> {
  if (keys.length === 0) return

  // Conserver les anciennes valeurs permet d'annuler le nettoyage legacy si IndexedDB échoue.
  const legacy = new Map<string, string | null>()
  try {
    for (const key of keys) legacy.set(key, localStorage.getItem(key))
  } catch (error) {
    updateStorageStatus({
      mode: db ? 'indexeddb' : 'localstorage',
      error: 'Lecture du stockage impossible : suppression annulée.',
    })
    throw error
  }

  try {
    // Retirer d'abord les copies historiques : une copie oubliée pourrait ressusciter
    // une donnée supprimée au prochain démarrage si IndexedDB est ensuite vidée.
    for (const key of keys) localStorage.removeItem(key)
    if (db) await write((store) => keys.forEach((key) => store.delete(key)))
    keys.forEach((key) => cache.delete(key))
    if (db) updateStorageStatus({ mode: 'indexeddb', error: null })
  } catch (error) {
    // Restaurer les copies legacy si une suppression échoue. Le cache reste inchangé.
    for (const [key, value] of legacy) {
      try {
        if (value === null) localStorage.removeItem(key)
        else localStorage.setItem(key, value)
      } catch {
        // Le statut ci-dessous signale que la suppression/restauration n'a pas été confirmée.
      }
    }
    updateStorageStatus({
      mode: db ? 'indexeddb' : 'localstorage',
      error: 'Suppression impossible : les données en mémoire ont été conservées. Vérifie le stockage local.',
    })
    throw error
  }
}

/** Écrit plusieurs valeurs dans une seule transaction IndexedDB. */
export async function setItemsAndWait(items: Record<string, unknown>): Promise<void> {
  const entries = Object.entries(items)
  if (db) {
    try {
      await write((store) => entries.forEach(([key, value]) => store.put(value, key)))
      entries.forEach(([key, value]) => cache.set(key, value))
      updateStorageStatus({ mode: 'indexeddb', error: null })
      return
    } catch (error) {
      updateStorageStatus({
        mode: 'indexeddb',
        error: 'Écriture IndexedDB impossible. La sauvegarde n’a pas été confirmée.',
      })
      throw error
    }
  }

  const previous = new Map(entries.map(([key]) => [key, readLegacy(key)] as const))
  try {
    for (const [key, value] of entries) {
      localStorage.setItem(key, JSON.stringify(value))
      const persisted = readLegacy(key)
      if (persisted === undefined || JSON.stringify(persisted) !== JSON.stringify(value)) {
        throw new Error('Le stockage local ne peut pas confirmer cette sauvegarde.')
      }
    }
    entries.forEach(([key, value]) => cache.set(key, value))
    updateStorageStatus({
      mode: 'localstorage',
      error: storageStatus.error ?? 'IndexedDB indisponible : la capacité de stockage est réduite. Exporte régulièrement une sauvegarde.',
    })
  } catch (error) {
    updateStorageStatus({
      mode: 'localstorage',
      error: 'Écriture impossible : le stockage local est peut-être plein. La restauration a été annulée.',
    })
    for (const [key, value] of previous) {
      if (value === undefined) removeLegacy(key)
      else writeLegacy(key, value)
    }
    throw error
  }
}

/** Écrit une valeur et attend la confirmation de persistance avant de poursuivre. */
export async function setItemAndWait(key: string, value: unknown): Promise<void> {
  await setItemsAndWait({ [key]: value })
}
