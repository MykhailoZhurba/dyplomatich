/** Дедлайн поточної фази: час у мс від епохи й чи рахувати хід самому, коли він мине */
export interface Deadline {
  at: number
  auto: boolean
}

/** Як дедлайн лежить у збереженні хоста. `repeatMs` задано, якщо хост просив той самий інтервал щофази */
export interface DeadlineSave extends Deadline {
  repeatMs?: number
}

/** Таймери, які можна підмінити в тестах */
export interface Timers {
  set(fn: () => void, ms: number): unknown
  clear(handle: unknown): void
}

/** Найдовший дедлайн, який приймаємо (і найдовший, що ставиться в setTimeout без переповнення) */
export const MAX_DEADLINE_MS = 30 * 24 * 3600_000
/** setTimeout переповнюється за ~24.8 доби: довші очікування розбиваємо на кроки */
const MAX_TIMER_MS = 2 ** 31 - 1

const realTimers: Timers = {
  set: (fn, ms) => {
    const h = setTimeout(fn, ms)
    h.unref?.()
    return h
  },
  clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>)
}

interface Options {
  now: () => number
  /** Дедлайн минув з увімкненим автоматичним розрахунком */
  onExpire: () => void
  timers?: Timers
}

/**
 * Дедлайн фази: ставиться, скидається, поновлюється на новій фазі (якщо хост просив повторювати інтервал)
 * і викликає `onExpire`, коли час вийшов і ввімкнено автоматичний розрахунок.
 * Не знає ні про рушій, ні про мережу: фазу йому повідомляє хост через `sync`.
 */
export class DeadlineClock {
  private current: DeadlineSave | null = null
  private phaseKey = ''
  private handle: unknown = null
  private readonly timers: Timers

  constructor(private readonly opts: Options) {
    this.timers = opts.timers ?? realTimers
  }

  get deadline(): Deadline | null {
    return this.current ? { at: this.current.at, auto: this.current.auto } : null
  }

  save(): DeadlineSave | null {
    return this.current ? { ...this.current } : null
  }

  /** Ставить дедлайн на цю фазу. `repeat` повторює той самий інтервал на кожній наступній фазі */
  set(phaseKey: string, at: number, auto: boolean, repeat: boolean): void {
    const span = at - this.opts.now()
    if (!Number.isFinite(at) || span <= 0) throw new Error('Дедлайн має бути в майбутньому')
    if (span > MAX_DEADLINE_MS) throw new Error('Дедлайн задалекий: не більше 30 діб')
    this.phaseKey = phaseKey
    this.current = { at, auto, ...(repeat ? { repeatMs: span } : {}) }
    this.arm()
  }

  clear(): void {
    this.current = null
    this.disarm()
  }

  /** Фаза (чи кінець гри) змінилась: дедлайн поновлюється на той самий інтервал або зникає */
  sync(phaseKey: string, over: boolean): void {
    if (phaseKey === this.phaseKey) return
    this.phaseKey = phaseKey
    const repeat = this.current?.repeatMs
    if (!this.current || over || !repeat) return this.clear()
    this.current = { ...this.current, at: this.opts.now() + repeat }
    this.arm()
  }

  /**
   * Відновлення зі збереження. Дедлайн, що вже минув, лишається (кнопку підсвічено),
   * але автоматичний розрахунок вимикається: хост щойно повернувся, гравці ще не підключились.
   */
  restore(phaseKey: string, save: DeadlineSave | undefined): void {
    this.phaseKey = phaseKey
    if (!save) return this.clear()
    const expired = save.at <= this.opts.now()
    this.current = expired ? { ...save, auto: false } : { ...save }
    this.arm()
  }

  /** Зупиняє таймер (гру закрито) */
  stop(): void {
    this.disarm()
  }

  private disarm(): void {
    if (this.handle !== null) this.timers.clear(this.handle)
    this.handle = null
  }

  private arm(): void {
    this.disarm()
    const d = this.current
    if (!d?.auto) return
    const wait = Math.max(0, d.at - this.opts.now())
    this.handle = this.timers.set(() => this.tick(), Math.min(wait, MAX_TIMER_MS))
  }

  private tick(): void {
    this.handle = null
    const d = this.current
    if (!d?.auto) return
    if (this.opts.now() < d.at) return this.arm()
    this.opts.onExpire()
  }
}

/** Рядок журналу про новий дедлайн: «через 2:30», за потреби з позначками (див. `i18n/messages.ts`) */
export function deadlineLine(spanMs: number, auto: boolean, repeat: boolean): string {
  const minutes = Math.max(1, Math.round(spanMs / 60_000))
  const time = `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`
  return `Хост встановив дедлайн фази: через ${time}${auto ? ', автоматичний розрахунок' : ''}${repeat ? ', повтор щофази' : ''}`
}
