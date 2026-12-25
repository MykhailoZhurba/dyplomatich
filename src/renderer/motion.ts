import { getSettings } from './settings'

/** Без анімацій: системне «зменшити рух» або швидкість руху «без анімації» в налаштуваннях. Усе показується одразу */
export const prefersReducedMotion = (): boolean =>
  getSettings().moveSpeed === 'off' || (typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
