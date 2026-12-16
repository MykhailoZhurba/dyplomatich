import { useSyncExternalStore } from 'react'
import { DEFAULT_UI_SCALE, parseUiScale } from '../shared/uiScale'

const COLOURBLIND_KEY = 'colourblind-mode'
const SCALE_KEY = 'ui-scale'

const read = (key: string): string | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage.getItem(key)
  } catch {
    return null
  }
}
const write = (key: string, value: string): void => {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, value)
  } catch {
    /* сховище недоступне: налаштування діє до закриття */
  }
}

let colourblind = read(COLOURBLIND_KEY) === '1'
let uiScale = parseUiScale(read(SCALE_KEY)) ?? DEFAULT_UI_SCALE
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export const getColourblind = (): boolean => colourblind
export const getUiScale = (): number => uiScale

/** Режим дальтоніка: візерунки держав на карті й у списках; діє одразу */
export function setColourblind(on: boolean): void {
  if (on === colourblind) return
  colourblind = on
  write(COLOURBLIND_KEY, on ? '1' : '0')
  emit()
}

/** Застосовує масштаб до вікна: Electron через міст preload, у браузері CSS `zoom` на корені */
export function applyUiScale(scale: number): void {
  if (typeof window !== 'undefined' && window.uiZoom) {
    window.uiZoom.set(scale)
    if (typeof document !== 'undefined') document.documentElement.style.removeProperty('zoom')
  } else if (typeof document !== 'undefined') {
    document.documentElement.style.setProperty('zoom', String(scale))
  }
}

/** Масштаб інтерфейсу: недозволене значення ігноруємо */
export function setUiScale(scale: number): void {
  const next = parseUiScale(scale)
  if (next === null || next === uiScale) return
  uiScale = next
  write(SCALE_KEY, String(next))
  applyUiScale(next)
  emit()
}

/** Підписка компонента на обидва налаштування */
export function useA11y(): { colourblind: boolean; uiScale: number } {
  useSyncExternalStore((cb) => {
    listeners.add(cb)
    return () => listeners.delete(cb)
  }, () => `${colourblind}|${uiScale}`, () => 'false|1')
  return { colourblind, uiScale }
}
