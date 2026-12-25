/** Синтетичні картинки для тестів обведення: без файлів і canvas, із зерном, щоб повторювались */
import type { Pixels } from './types'

export type Rgb = [number, number, number]

export function random(seed: number): () => number {
  let s = seed >>> 0
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296
}

export function paint(width: number, height: number, at: (x: number, y: number) => Rgb): Pixels {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) data.set([...at(x, y), 255], (y * width + x) * 4)
  }
  return { width, height, data }
}

/** Шум, як після сильного стискання: однаковий зсув яскравості в кожному пікселі */
export function noisy(px: Pixels, amplitude: number, seed = 3): Pixels {
  const rnd = random(seed)
  const data = Uint8ClampedArray.from(px.data)
  for (let i = 0; i < data.length; i += 4) {
    const d = (rnd() - 0.5) * 2 * amplitude
    for (let k = 0; k < 3; k++) data[i + k] = data[i + k]! + d
  }
  return { ...px, data }
}

export function blurred(px: Pixels, times = 1): Pixels {
  let data = px.data
  for (let n = 0; n < times; n++) {
    const next = Uint8ClampedArray.from(data)
    for (let y = 1; y < px.height - 1; y++) {
      for (let x = 1; x < px.width - 1; x++) {
        for (let k = 0; k < 3; k++) {
          let sum = 0
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) sum += data[((y + dy) * px.width + x + dx) * 4 + k]!
          next[(y * px.width + x) * 4 + k] = sum / 9
        }
      }
    }
    data = next
  }
  return { ...px, data }
}

/** Нерівне освітлення фото: темніше ліворуч, хвилі по висоті */
export function unevenLight(px: Pixels): Pixels {
  const data = Uint8ClampedArray.from(px.data)
  for (let i = 0; i < data.length; i += 4) {
    const x = (i / 4) % px.width
    const y = Math.floor(i / 4 / px.width)
    const light = (0.62 + (0.38 * x) / px.width) * (0.85 + 0.15 * Math.sin(y / 40))
    for (let k = 0; k < 3; k++) data[i + k] = (data[i + k]! * 0.75 + 45) * light
  }
  return { ...px, data }
}
