import { useEffect, useRef } from 'react'
import { hotkeyAction, isTypingTarget, tabIsOurs, type HotkeyAction } from './hotkeys'

/** Відкрите модальне вікно (меню, діалог перевірки): гарячі клавіші мовчать */
const modalOpen = (): boolean => document.querySelector('[aria-modal="true"]') !== null

/**
 * Підписка на гарячі клавіші наказів. `onAction` повертає true, якщо дію виконано
 * (тоді подія не йде далі, наприклад Tab не рухає фокус).
 */
export function useHotkeys(enabled: boolean, onAction: (action: HotkeyAction) => boolean): void {
  const handler = useRef(onAction)
  useEffect(() => {
    handler.current = onAction
  })
  useEffect(() => {
    if (!enabled) return
    const listener = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || isTypingTarget(e.target as HTMLElement | null) || modalOpen()) return
      const action = hotkeyAction({ code: e.code, shift: e.shiftKey, ctrl: e.ctrlKey, alt: e.altKey, meta: e.metaKey })
      if (!action || ((action.type === 'nextUnit' || action.type === 'prevUnit') && !tabIsOurs(e.target as HTMLElement | null))) return
      if (handler.current(action)) e.preventDefault()
    }
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [enabled])
}
