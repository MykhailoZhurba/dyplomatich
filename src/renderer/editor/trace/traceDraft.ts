/** Чернетка обведення в IndexedDB. Копія в пам'яті рятує, коли сховище недоступне */
import type { TraceDoc } from '../../../shared/mapTrace/types'
import { isTraceDoc } from './draftCheck'

export interface Draft {
  doc: TraceDoc
  picture: Blob
}

const DB = 'diplomatych-trace'
const STORE = 'draft'
const KEY = 'current'
let memory: Draft | null = null

function run<T>(mode: IDBTransactionMode, act: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((done, fail) => {
    const open = indexedDB.open(DB, 1)
    open.onupgradeneeded = () => open.result.createObjectStore(STORE)
    open.onerror = () => fail(open.error)
    open.onsuccess = () => {
      const db = open.result
      const tx = db.transaction(STORE, mode)
      const request = act(tx.objectStore(STORE))
      tx.oncomplete = () => {
        db.close()
        done(request.result)
      }
      tx.onabort = tx.onerror = () => {
        db.close()
        fail(tx.error)
      }
    }
  })
}

export async function loadDraft(): Promise<Draft | null> {
  if (memory) return memory
  try {
    const raw = (await run('readonly', (s) => s.get(KEY))) as Partial<Draft> | undefined
    return raw && raw.picture instanceof Blob && isTraceDoc(raw.doc) ? { doc: raw.doc, picture: raw.picture } : null
  } catch {
    return null
  }
}

/** false: на диск не записано, чернетка живе лише до закриття застосунку */
export async function saveDraft(draft: Draft): Promise<boolean> {
  memory = draft
  try {
    await run('readwrite', (s) => s.put(draft, KEY))
    return true
  } catch {
    return false
  }
}
