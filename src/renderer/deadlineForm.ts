/** Скільки годин можна вказати в режимі «через N годин» (30 діб, як і на хості) */
export const MAX_HOURS = 720

export type DeadlineMode = 'in' | 'at'

/**
 * Дедлайн у мс від епохи з того, що ввів хост: `hours` для режиму «через», `local` («2026-12-20T18:00» з поля datetime-local) для «до».
 * null, якщо ввід порожній, некоректний чи час не в майбутньому.
 */
export function deadlineFromForm(mode: DeadlineMode, hours: string, local: string, now: number): number | null {
  const at = mode === 'in' ? now + Number(hours.replace(',', '.')) * 3600_000 : local ? new Date(local).getTime() : Number.NaN
  if (!Number.isFinite(at) || (mode === 'in' && !hours.trim())) return null
  return at > now && at - now <= MAX_HOURS * 3600_000 ? Math.round(at) : null
}
