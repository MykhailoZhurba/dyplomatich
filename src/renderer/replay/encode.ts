import { GIFEncoder, applyPalette, quantize } from 'gifenc'

export interface RasterFrame {
  rgba: Uint8ClampedArray
  width: number
  height: number
  /** Скільки показувати кадр, мс */
  delay: number
}

/**
 * Пише GIF, що крутиться без кінця, кадр за кадром (сирі пікселі всієї партії в пам'яті не тримаємо).
 * Кожен кадр має власну палітру з 256 кольорів.
 */
export function gifWriter(): { add: (f: RasterFrame) => void; finish: () => Uint8Array } {
  const gif = GIFEncoder()
  let first = true
  return {
    add(f) {
      const palette = quantize(f.rgba, 256)
      gif.writeFrame(applyPalette(f.rgba, palette), f.width, f.height, { palette, delay: f.delay, ...(first ? { repeat: 0 } : {}) })
      first = false
    },
    finish() {
      gif.finish()
      return gif.bytes()
    }
  }
}

/** Скільки показувати кадр: останній (результат партії) стоїть утричі довше */
export const frameDelay = (base: number, i: number, count: number): number => Math.round(i === count - 1 ? base * 3 : base)
