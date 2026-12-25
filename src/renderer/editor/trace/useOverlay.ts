/** Накладка з кольорами ділянок і межами як картинка для SVG */
import { useEffect, useRef, useState } from 'react'
import type { Regions } from '../../../shared/mapTrace/types'
import { paintOverlay } from './tint'

export function useOverlay(regions: Regions, colors: string[], loose?: { wall: Uint8Array; drawn: Uint8Array }): string | null {
  const [url, setUrl] = useState<string | null>(null)
  const canvas = useRef<HTMLCanvasElement | null>(null)
  const key = colors.join()
  const { wall, drawn } = loose ?? {}

  useEffect(() => {
    let stale = false
    const c = (canvas.current ??= document.createElement('canvas'))
    c.width = regions.width
    c.height = regions.height
    const pixels = new Uint8ClampedArray(paintOverlay(regions, key.split(','), wall && drawn && { wall, drawn }).buffer)
    c.getContext('2d')?.putImageData(new ImageData(pixels, regions.width, regions.height), 0, 0)
    // саме toDataURL: toBlob чекає простою браузера й після клавіші запізнюється на секунду
    const next = c.toDataURL('image/png')
    const image = new Image()
    image.src = next
    // міняємо лише розкодовану картинку, щоб накладка не блимала
    void image.decode().catch(() => undefined).then(() => stale || setUrl(next))
    return () => {
      stale = true
    }
  }, [regions, wall, drawn, key])

  return url
}
