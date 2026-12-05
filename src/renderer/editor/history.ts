export const HISTORY_LIMIT = 100

export interface History<T> {
  past: T[]
  present: T
  future: T[]
  /** Стан до початку перетягування: у минуле потрапляє один раз, коли жест завершено */
  base: T | null
}

export type HistoryAction<T> =
  | { type: 'set'; doc: T }
  | { type: 'live'; doc: T }
  | { type: 'settle' }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'reset'; doc: T }

export const initHistory = <T,>(doc: T): History<T> => ({ past: [], present: doc, future: [], base: null })

const push = <T,>(past: T[], doc: T): T[] => [...past, doc].slice(-HISTORY_LIMIT)

/** Редуктор історії: «live» змінює стан під час жесту, «settle» фіксує жест як один крок скасування */
export function historyReducer<T>(h: History<T>, a: HistoryAction<T>): History<T> {
  switch (a.type) {
    case 'reset': return initHistory(a.doc)
    case 'set':
      return a.doc === h.present ? h : { past: push(h.past, h.present), present: a.doc, future: [], base: null }
    case 'live':
      return { ...h, present: a.doc, base: h.base ?? h.present }
    case 'settle':
      if (h.base === null) return h
      return h.base === h.present ? { ...h, base: null } : { past: push(h.past, h.base), present: h.present, future: [], base: null }
    case 'undo': {
      const prev = h.past[h.past.length - 1]
      return prev === undefined ? h : { past: h.past.slice(0, -1), present: prev, future: [h.present, ...h.future], base: null }
    }
    case 'redo': {
      const next = h.future[0]
      return next === undefined ? h : { past: push(h.past, h.present), present: next, future: h.future.slice(1), base: null }
    }
  }
}
