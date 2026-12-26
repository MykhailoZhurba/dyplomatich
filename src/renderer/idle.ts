import { useSyncExternalStore } from 'react'
import type { UnitType } from '../core'
import { prefersReducedMotion } from './motion'
import { useSettings } from './settings'

/**
 * Спокій юнітів: солдати озираються, кораблі гойдаються. Кадри перемикає один таймер на всі карти вікна, а не CSS-анімації:
 * сотня безкінечних анімацій змушує браузер працювати на кожен кадр екрана, а тут карта оновлюється двічі на секунду.
 */
const TICK = 500
/** Кадри спокою за поділками: солдат здебільшого стоїть, часом озирається */
const IDLE: Record<UnitType, readonly number[]> = {
  army: [0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 0, 3, 3, 0],
  fleet: [0, 1, 2, 3]
}

/** Кадр на поділці `tick`; `phase` розводить юніти в часі. Без поділки (рух вимкнено) юніт стоїть у першому кадрі */
export const idleFrame = (type: UnitType, tick: number | null, phase: number): number =>
  tick === null ? 0 : IDLE[type][(tick + phase) % IDLE[type].length]!

let tick = 0
let timer: number | undefined
const listeners = new Set<() => void>()

function onTick(listener: () => void): () => void {
  listeners.add(listener)
  timer ??= window.setInterval(() => {
    tick++
    listeners.forEach((l) => l())
  }, TICK)
  return () => {
    listeners.delete(listener)
    if (listeners.size) return
    window.clearInterval(timer)
    timer = undefined
  }
}
const never = () => () => undefined

/** Номер поділки спокою або null, якщо «Живі юніти» вимкнено чи діє «зменшити рух» */
export function useIdleTick(): number | null {
  const on = useSettings().idleUnits && !prefersReducedMotion()
  return useSyncExternalStore(on ? onTick : never, () => (on ? tick : null), () => null)
}
