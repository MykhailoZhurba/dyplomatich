import { weekOfTurn, type CalendarDate } from '../../core/calendar'
import { t, type Key } from './index'

const month = (d: CalendarDate): string => t(`calendar.month.${d.month}` as Key)

/** Дати тижня ходу: «4–10 серпня 1914», «28 липня – 3 серпня 1914», «29 грудня 1914 – 4 січня 1915» */
export function weekRange(turn: number): string {
  const { start: a, end: b } = weekOfTurn(turn)
  if (a.year !== b.year) return `${a.day} ${month(a)} ${a.year} – ${b.day} ${month(b)} ${b.year}`
  if (a.month !== b.month) return `${a.day} ${month(a)} – ${b.day} ${month(b)} ${b.year}`
  return `${a.day}–${b.day} ${month(b)} ${b.year}`
}

/** «Тиждень 2 · 4–10 серпня 1914» */
export const weekLabel = (turn: number): string => `${t('calendar.week', { week: weekOfTurn(turn).week })} · ${weekRange(turn)}`
