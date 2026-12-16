import { useCallback, useEffect, useState } from 'react'
import { without } from './versionsView'
import type { AppVersionInfo, DownloadProgress } from '../shared/versions'

/** Відомості про цю копію гри; `null`, поки не прийшли, або в браузері без Electron */
export function useAppInfo(): AppVersionInfo | null {
  const [info, setInfo] = useState<AppVersionInfo | null>(null)
  useEffect(() => {
    let alive = true
    window.versions?.info().then((i) => { if (alive) setInfo(i) }, () => undefined)
    return () => { alive = false }
  }, [])
  return info
}

/** Прогрес завантажень за номером версії; відписується при закритті екрана */
export function useDownloadProgress(): { progress: Record<string, DownloadProgress>; clear: (version: string) => void } {
  const [progress, setProgress] = useState<Record<string, DownloadProgress>>({})
  useEffect(() => window.versions?.onProgress((p) => setProgress((cur) => ({ ...cur, [p.version]: p }))), [])
  const clear = useCallback((version: string) => setProgress((cur) => without(cur, version)), [])
  return { progress, clear }
}
