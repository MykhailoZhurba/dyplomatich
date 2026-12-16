/** Дозволені масштаби інтерфейсу: 90 %, 100 %, 115 %, 130 %, 150 % */
export const UI_SCALES = [0.9, 1, 1.15, 1.3, 1.5] as const
export const DEFAULT_UI_SCALE = 1

/** Перевіряє число зі сховища чи IPC: лише значення зі списку, інакше null */
export function parseUiScale(raw: unknown): number | null {
  const n = typeof raw === 'string' ? Number(raw) : raw
  return typeof n === 'number' && (UI_SCALES as readonly number[]).includes(n) ? n : null
}

/** Підпис масштабу у відсотках: 1.15 → "115 %" */
export const uiScaleLabel = (scale: number): string => `${Math.round(scale * 100)} %`
