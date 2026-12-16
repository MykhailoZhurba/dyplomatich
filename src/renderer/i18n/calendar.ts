import { weekOfTurn, type CalendarDate } from '../../core/calendar'
import { t, type Key } from './index'

const month = (d: CalendarDate): string => t(`calendar.month.${d.month}` as Key)

/** Дати тижня ходу: «4–10 серпня 1914», «28 липня – 3 серпня 1914», «29 грудня 1914 – 4 січня 1915» */
export function weekRange(turn: number, startWeek = 1): string {
  const { start: a, end: b } = weekOfTurn(turn, startWeek)
  if (a.year !== b.year) return `${a.day} ${month(a)} ${a.year} – ${b.day} ${month(b)} ${b.year}`
  if (a.month !== b.month) return `${a.day} ${month(a)} – ${b.day} ${month(b)} ${b.year}`
  return `${a.day}–${b.day} ${month(b)} ${b.year}`
}

/** «Тиждень 2 · 4–10 серпня 1914» */
export const weekLabel = (turn: number, startWeek = 1): string => `${t('calendar.week', { week: weekOfTurn(turn, startWeek).week })} · ${weekRange(turn, startWeek)}`

/** «Хід 3» чи, коли є ліміт, «Хід 3 з 10» (після ліміту показуємо останній хід) */
export const turnLabel = (s: { turn: number; options?: { turnLimit?: number } }): string => {
  const limit = s.options?.turnLimit
  return limit ? t('phase.turnOf', { turn: Math.min(s.turn, limit), limit }) : t('phase.turn', { turn: s.turn })
}
