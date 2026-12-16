import { useEffect, useState } from 'react'
import { nextIndex, STEPS, type TutorialCtx, type TutorialStep } from './steps'

export interface TutorialState {
  index: number
  step: TutorialStep
  /** Тренер показано (після «Пропустити навчання» чи «Продовжити гру» ховається) */
  open: boolean
  /** Що підсвітити на карті зараз */
  highlight: string[]
  next: () => void
  close: () => void
}

/** Стан тренера: поточний крок (сам рухається, коли крок виконано) і видимість панелі */
export function useTutorial(ctx: TutorialCtx, enabled: boolean): TutorialState {
  const [index, setIndex] = useState(0)
  const [open, setOpen] = useState(enabled)
  useEffect(() => {
    if (!open) return
    const n = nextIndex(index, ctx)
    if (n !== index) setIndex(n)
  })
  const step = STEPS[index] as TutorialStep
  return {
    index,
    step,
    open,
    highlight: open && step.highlight ? step.highlight(ctx) : [],
    next: () => setIndex((i) => Math.min(i + 1, STEPS.length - 1)),
    close: () => setOpen(false)
  }
}
