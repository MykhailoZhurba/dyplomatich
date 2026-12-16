/**
 * Календар гри: один хід = один тиждень. Хід 1 це перший тиждень Першої світової війни,
 * від 28 липня 1914 (Австро-Угорщина оголосила війну Сербії). Дата не зберігається окремо:
 * її виводимо з `GameState.turn`, тож вона сама йде в збереження, запис партії й мережу.
 */
export interface CalendarDate {
  year: number
  /** 0 = січень */
  month: number
  day: number
}

export interface GameWeek {
  week: number
  start: CalendarDate
  end: CalendarDate
}

const WAR_START_UTC = Date.UTC(1914, 6, 28)
const DAY_MS = 86_400_000

const toDate = (ms: number): CalendarDate => {
  const d = new Date(ms)
  return { year: d.getUTCFullYear(), month: d.getUTCMonth(), day: d.getUTCDate() }
}

/**
 * `startWeek`: тиждень, з якого починається партія (хід 1 = `startWeek`, типово 1), див. `GameOptions.startWeek`.
 */
export function weekOfTurn(turn: number, startWeek = 1): GameWeek {
  const week = Math.max(1, Math.floor(startWeek)) + Math.max(1, Math.floor(turn)) - 1
  const startMs = WAR_START_UTC + (week - 1) * 7 * DAY_MS
  return { week, start: toDate(startMs), end: toDate(startMs + 6 * DAY_MS) }
}
