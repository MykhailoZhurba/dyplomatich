import { useCallback, useEffect, useState } from 'react'

/** Скільки провінція лишається обведеною після «показати на карті», мс: три блимання `focus-province` */
const FOCUS_MS = 4000

export interface MapFocus {
  provinces: string[]
  n: number
}

/** «Показати на карті»: карта центрується на провінції й обводить її на кілька секунд */
export function useMapFocus(): { focus: MapFocus | null; show: (province: string) => void } {
  const [focus, setFocus] = useState<MapFocus | null>(null)
  useEffect(() => {
    if (!focus) return
    const timer = setTimeout(() => setFocus(null), FOCUS_MS)
    return () => clearTimeout(timer)
  }, [focus])
  // Час замість лічильника: номер не збігається з показом події в підсумку ходу
  const show = useCallback((province: string) => setFocus({ provinces: [province], n: Date.now() }), [])
  return { focus, show }
}
