import type { PowerId } from '../core'

/** Ролі людей в одній державі, від старшої. Усіх, крім жителя, у державі щонайбільше по одному */
export const ROLES = ['head', 'marshal', 'foreign', 'culture', 'citizen'] as const
export type Role = (typeof ROLES)[number]

/** `army`: накази, відступи, ФОРМ, назви юнітів, прохання до ботів. `diplomacy`: союзи, зради, договори, нічия. `press`: газета держави (гра з ведучим) */
export type Right = 'army' | 'diplomacy' | 'press'

const RIGHTS: Record<Role, readonly Right[]> = {
  head: ['army', 'diplomacy', 'press'],
  marshal: ['army'],
  foreign: ['diplomacy'],
  // Міністр культури пише газету (лише гра з ведучим)
  culture: ['press'],
  citizen: []
}

/** Людина в грі: без `role` (старий клієнт, старий хост чи старе збереження) вона глава держави */
export interface Seat {
  power: PowerId | null
  role?: Role
}

export const isRole = (x: unknown): x is Role => ROLES.includes(x as Role)

export const roleOf = (s: Seat): Role | null => (s.power ? (s.role ?? 'head') : null)

export const can = (s: Seat, right: Right): boolean => {
  const role = roleOf(s)
  return role !== null && RIGHTS[role].includes(right)
}

/** Люди держави, від старшої ролі */
export const crewOf = <T extends Seat>(seats: readonly T[], power: PowerId): T[] =>
  seats.filter((s) => s.power === power).sort((a, b) => ROLES.indexOf(roleOf(a) as Role) - ROLES.indexOf(roleOf(b) as Role))

/** Чи вільна роль у складі держави (жителів скільки завгодно) */
export const roleFree = (crew: readonly Seat[], role: Role): boolean => role === 'citizen' || !crew.some((s) => roleOf(s) === role)

/** Держави, де є людина з цим правом, без повторів */
export const powersWith = (seats: readonly Seat[], right: Right): PowerId[] => [...new Set(seats.flatMap((s) => (s.power && can(s, right) ? [s.power] : [])))]
