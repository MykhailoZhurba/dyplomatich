import { describe, expect, it } from 'vitest'
import { frameDelay, gifWriter } from './encode'

describe('GIF запису партії', () => {
  it('кодує кадри у файл GIF89a', () => {
    const frame = (r: number) => ({ rgba: new Uint8ClampedArray(4 * 4 * 4).fill(r), width: 4, height: 4, delay: 500 })
    const w = gifWriter()
    w.add(frame(10))
    w.add(frame(200))
    const bytes = w.finish()
    expect(new TextDecoder().decode(bytes.slice(0, 6))).toBe('GIF89a')
    expect(bytes.at(-1)).toBe(0x3b) // кінець файлу
  })

  it('останній кадр стоїть довше', () => {
    expect(frameDelay(800, 0, 3)).toBe(800)
    expect(frameDelay(800, 2, 3)).toBe(2400)
  })
})
