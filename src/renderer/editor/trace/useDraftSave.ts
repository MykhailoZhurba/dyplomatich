/** Зберігає чернетку за секунду після зміни й коли гравець іде з екрана */
import { useEffect, useRef } from 'react'
import type { TraceDoc } from '../../../shared/mapTrace/types'
import { saveDraft } from './traceDraft'

export function useDraftSave(doc: TraceDoc, picture: Blob, onFail: () => void): void {
  const pending = useRef<TraceDoc | null>(null)
  const flush = useRef(() => {})
  flush.current = () => {
    const next = pending.current
    pending.current = null
    if (next) void saveDraft({ doc: next, picture }).then((ok) => ok || onFail())
  }
  useEffect(() => {
    pending.current = doc
    const timer = setTimeout(() => flush.current(), 1000)
    return () => clearTimeout(timer)
  }, [doc])
  useEffect(() => {
    const now = () => flush.current()
    window.addEventListener('pagehide', now)
    document.addEventListener('visibilitychange', now)
    return () => {
      window.removeEventListener('pagehide', now)
      document.removeEventListener('visibilitychange', now)
      now()
    }
  }, [])
}
