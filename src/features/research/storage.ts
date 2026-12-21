import type { Simulation } from './engine'
export interface Session {
  id: string; date: string; tasks: boolean[]; answers: number[]; feedback: string; sus: number
}
export interface SavedRun { id: string; at: string; result: Simulation }
type Stores = { runs: SavedRun; sessions: Session }

let database: Promise<IDBDatabase> | undefined
function open() {
  return database ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('queueflow-research', 1)
    req.onupgradeneeded = () => {
      req.result.createObjectStore('runs', { keyPath: 'id' })
      req.result.createObjectStore('sessions', { keyPath: 'id' })
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => { database = undefined; reject(req.error) }
  })
}
export async function read<K extends keyof Stores>(name: K): Promise<Stores[K][]> {
  const db = await open()
  return new Promise((resolve, reject) => {
    const req = db.transaction(name, 'readonly').objectStore(name).getAll()
    req.onsuccess = () => resolve(req.result as Stores[K][])
    req.onerror = () => reject(req.error)
  })
}
export async function save<K extends keyof Stores>(name: K, value: Stores[K]) {
  const db = await open()
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(name, 'readwrite')
    tx.objectStore(name).put(value)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
  })
}

