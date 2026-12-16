/** Системне «зменшити рух»: анімацій немає, усе показується одразу (CSS робить те саме для переходів) */
export const prefersReducedMotion = (): boolean => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
