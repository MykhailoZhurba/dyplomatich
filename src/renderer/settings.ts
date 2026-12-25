import { useSyncExternalStore } from 'react'

/** Швидкість руху юнітів на карті */
export const MOVE_SPEEDS = ['normal', 'fast', 'off'] as const
export type MoveSpeed = (typeof MOVE_SPEEDS)[number]

/**
 * Налаштування гравця з екрана «Налаштування». Мова, масштаб, режим дальтоніка, режим стрімера й сповіщення
 * мають власні сховища (`i18n`, `a11y`, `alerts`), екран лише збирає їх разом.
 */
export interface Settings {
  fullscreen: boolean
  moveSpeed: MoveSpeed
  /** Юніти на місці ворушаться (озираються, гойдаються на хвилях) */
  idleUnits: boolean
  /** Підказка над провінцією під мишею */
  tooltips: boolean
  /** Легенда стрілок унизу карти */
  legend: boolean
  /** Підсумок ходу відкривається сам після розрахунку */
  autoSummary: boolean
  /** Попередження про сумнівні накази перед здачею */
  orderCheck: boolean
  /** Чат розгорнутий на початку партії */
  chatOpen: boolean
  /** Гучність звуків, 0–100 */
  volume: number
}

export const DEFAULT_SETTINGS: Settings = {
  fullscreen: false,
  moveSpeed: 'normal',
  idleUnits: true,
  tooltips: true,
  legend: true,
  autoSummary: true,
  orderCheck: true,
  chatOpen: true,
  volume: 70
}

const KEY = 'settings'
/** Тривалість руху юніта, мс (CSS-змінна --move-ms) */
const MOVE_MS: Record<MoveSpeed, number> = { normal: 1400, fast: 500, off: 0 }

/** Читає збережене: невідомі поля й неправильні типи стають типовими значеннями */
export function parseSettings(raw: string | null): Settings {
  let o: Record<string, unknown> = {}
  try {
    const v: unknown = raw ? JSON.parse(raw) : null
    if (v && typeof v === 'object' && !Array.isArray(v)) o = v as Record<string, unknown>
  } catch {
    // зіпсований запис: беремо типові
  }
  const d = DEFAULT_SETTINGS
  const bool = (k: 'fullscreen' | 'idleUnits' | 'tooltips' | 'legend' | 'autoSummary' | 'orderCheck' | 'chatOpen'): boolean => (typeof o[k] === 'boolean' ? o[k] : d[k])
  const speed = MOVE_SPEEDS.find((s) => s === o['moveSpeed']) ?? d.moveSpeed
  const volume = typeof o['volume'] === 'number' && Number.isFinite(o['volume']) ? Math.min(100, Math.max(0, Math.round(o['volume']))) : d.volume
  return {
    fullscreen: bool('fullscreen'),
    moveSpeed: speed,
    idleUnits: bool('idleUnits'),
    tooltips: bool('tooltips'),
    legend: bool('legend'),
    autoSummary: bool('autoSummary'),
    orderCheck: bool('orderCheck'),
    chatOpen: bool('chatOpen'),
    volume
  }
}

const readStored = (): string | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY)
  } catch {
    return null
  }
}

let current = parseSettings(readStored())
const listeners = new Set<() => void>()

export const getSettings = (): Settings => current

/** Рух юнітів у CSS: тривалість переходу, а з «без анімації» ще й вимкнення всіх анімацій */
function applyMotion(): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.style.setProperty('--move-ms', `${MOVE_MS[current.moveSpeed]}ms`)
  root.toggleAttribute('data-still', current.moveSpeed === 'off')
  root.toggleAttribute('data-calm', !current.idleUnits)
}

/** Змінює налаштування: діє одразу й запам'ятовується */
export function setSettings(patch: Partial<Settings>): void {
  const wasFullscreen = current.fullscreen
  current = { ...current, ...patch }
  try {
    localStorage.setItem(KEY, JSON.stringify(current))
  } catch {
    // сховище недоступне: вибір діє до закриття
  }
  applyMotion()
  if (current.fullscreen !== wasFullscreen) window.screenMode?.setFullscreen(current.fullscreen)
  listeners.forEach((l) => l())
}

/** Один раз на старті: рух, повний екран і стеження за F11 чи кнопкою вікна */
export function initSettings(): void {
  applyMotion()
  if (!window.screenMode) return
  if (current.fullscreen) window.screenMode.setFullscreen(true)
  window.screenMode.onChange((on) => { if (on !== current.fullscreen) setSettings({ fullscreen: on }) })
}

export function useSettings(): Settings {
  return useSyncExternalStore((cb) => {
    listeners.add(cb)
    return () => listeners.delete(cb)
  }, getSettings, () => DEFAULT_SETTINGS)
}
