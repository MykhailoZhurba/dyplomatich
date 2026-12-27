/** Межі й ділянки чернетки. Перераховуються лише після завершеної зміни */
import { useEffect, useMemo, useRef, useState } from 'react'
import { detectWalls } from '../../../shared/mapTrace/detect'
import { joinRegions, regionsOf } from '../../../shared/mapTrace/regions'
import { rasterWalls } from '../../../shared/mapTrace/walls'
import type { Pixels, TraceDoc } from '../../../shared/mapTrace/types'

/** Скільки результатів «Знайти межі» тримати для скасування й повтору */
const KEEP = 4

export function useWalls(doc: TraceDoc, pixels: Pixels) {
  const cache = useRef(new Map<number, Uint8Array>())
  const [auto, setAuto] = useState<{ level: number; mask: Uint8Array } | null>(null)
  const level = doc.sensitivity

  useEffect(() => {
    if (level === null) return
    // перший пошук триває секунду-дві: спершу даємо браузеру намалювати напис «шукаю»
    const timer = setTimeout(() => {
      const mask = cache.current.get(level) ?? detectWalls(pixels, level)
      cache.current.delete(level)
      cache.current.set(level, mask)
      for (const old of cache.current.keys()) if (cache.current.size > KEEP) cache.current.delete(old)
      setAuto({ level, mask })
    }, cache.current.has(level) ? 0 : 30)
    return () => clearTimeout(timer)
  }, [level, pixels])

  const autoMask = level === null ? null : auto?.mask ?? null
  const { width, height, strokes, joins, minArea } = doc
  const drawn = useMemo(() => rasterWalls({ width, height, strokes }, null), [width, height, strokes])
  const wall = useMemo(() => rasterWalls({ width, height, strokes }, autoMask), [width, height, strokes, autoMask])
  const base = useMemo(() => regionsOf(wall, width, height, { minArea }), [wall, width, height, minArea])
  const regions = useMemo(() => joinRegions(base, joins), [base, joins])
  return { wall, drawn, regions, busy: level !== null && auto?.level !== level }
}
