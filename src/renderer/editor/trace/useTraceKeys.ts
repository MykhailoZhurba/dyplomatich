/** Клавіші обведення; за фізичною клавішею, тож працюють і в українській розкладці */
import { useEffect, useRef } from 'react'
import type { Tool } from './BoundsPanel'

interface Keys {
  step: string
  undo: (redo: boolean) => void
  tool: (tool: Tool) => void
  pencil: { drawing: () => boolean; finish: () => void; back: () => void; cancel: () => void }
}

const TOOL_KEYS: Record<string, Tool> = { KeyP: 'pencil', KeyE: 'erase', KeyJ: 'join' }

const typing = (el: EventTarget | null): boolean =>
  el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || (el instanceof HTMLInputElement && el.type !== 'range')

export function useTraceKeys(keys: Keys): void {
  const ref = useRef(keys)
  ref.current = keys
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (typing(e.target) || e.altKey) return
      const { step, undo, tool, pencil } = ref.current
      if (e.ctrlKey || e.metaKey) {
        if (e.code !== 'KeyZ' && e.code !== 'KeyY') return
        undo(e.code === 'KeyY' || e.shiftKey)
      } else if (step !== 'bounds') return
      else if (TOOL_KEYS[e.code]) tool(TOOL_KEYS[e.code]!)
      else if (!pencil.drawing()) return
      else if (e.key === 'Enter') pencil.finish()
      else if (e.key === 'Backspace') pencil.back()
      else if (e.key === 'Escape') pencil.cancel()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
