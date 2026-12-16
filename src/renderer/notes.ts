/** Приватні мітки гравця на карті: лише на його ПК, у localStorage за ключем партії */

export interface Note {
  /** Провінція (одна мітка на провінцію) */
  prov: string
  text: string
}

export const MAX_NOTE_LEN = 200
export const MAX_NOTES = 100
export const MAX_GAMES = 20

const KEY = 'map-notes'

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>
interface Stored {
  v: 1
  /** Ключ партії → мітки й час останнього звернення (найстаріші витісняються) */
  games: Record<string, { at: number; notes: Note[] }>
}

/** Лише добре сформовані мітки: текст обрізається, повтори провінції й понад ліміт відкидаються */
export function cleanNotes(raw: unknown): Note[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const out: Note[] = []
  for (const n of raw) {
    if (typeof n !== 'object' || n === null) continue
    const { prov, text } = n as Record<string, unknown>
    if (typeof prov !== 'string' || !prov || prov.length > 64 || typeof text !== 'string' || seen.has(prov)) continue
    const trimmed = text.trim().slice(0, MAX_NOTE_LEN)
    if (!trimmed) continue
    seen.add(prov)
    out.push({ prov, text: trimmed })
    if (out.length >= MAX_NOTES) break
  }
  return out
}

/** Додає чи змінює мітку провінції; порожній текст прибирає її. Новий список, старий не змінюється */
export function setNote(notes: readonly Note[], prov: string, text: string): Note[] {
  const rest = notes.filter((n) => n.prov !== prov)
  const trimmed = text.trim().slice(0, MAX_NOTE_LEN)
  if (!trimmed) return rest
  const next = notes.some((n) => n.prov === prov) ? notes.map((n) => (n.prov === prov ? { prov, text: trimmed } : n)) : [...rest, { prov, text: trimmed }]
  return next.slice(0, MAX_NOTES)
}

/** Прибирає мітку провінції; новий список */
export const removeNote = (notes: readonly Note[], prov: string): Note[] => notes.filter((n) => n.prov !== prov)

/** Чи можна додати мітку ще в одну провінцію */
export const canAddNote = (notes: readonly Note[], prov: string): boolean => notes.length < MAX_NOTES || notes.some((n) => n.prov === prov)

function read(storage: Storage): Stored {
  try {
    const s = JSON.parse(storage.getItem(KEY) ?? 'null') as Stored | null
    if (s && s.v === 1 && typeof s.games === 'object' && s.games !== null && !Array.isArray(s.games)) return s
  } catch {
    // зіпсований запис: починаємо з порожнього
  }
  return { v: 1, games: {} }
}

export function loadNotes(storage: Storage, gameKey: string): Note[] {
  return cleanNotes(read(storage).games[gameKey]?.notes)
}

/** Записує мітки партії. Порожній список прибирає запис; партій зберігаємо не більше MAX_GAMES */
export function saveNotes(storage: Storage, gameKey: string, notes: readonly Note[], now: number = Date.now()): void {
  const all = read(storage)
  const games = { ...all.games }
  const clean = cleanNotes(notes)
  if (clean.length) games[gameKey] = { at: now, notes: clean }
  else delete games[gameKey]
  const keep = Object.entries(games).sort((a, b) => (b[1].at || 0) - (a[1].at || 0)).slice(0, MAX_GAMES)
  try {
    storage.setItem(KEY, JSON.stringify({ v: 1, games: Object.fromEntries(keep) } satisfies Stored))
  } catch {
    // сховище недоступне чи переповнене: мітки живуть до закриття партії
  }
}
