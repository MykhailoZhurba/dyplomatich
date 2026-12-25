import { describe, expect, it } from 'vitest'
import { FRAMES, NATIONS, nationOf, unitSheet } from './unitArt'

/** Розміри PNG з data URL (заголовок IHDR) */
const pngSize = (url: string): [number, number] => {
  const b = Buffer.from(url.split(',')[1]!, 'base64')
  return [b.readUInt32BE(16), b.readUInt32BE(20)]
}

describe('моделі юнітів', () => {
  it('у кожної держави свої армія і флот, у смузі рівно FRAMES квадратних кадрів', () => {
    const sheets = NATIONS.flatMap((n) => [unitSheet('army', n), unitSheet('fleet', n)])
    expect(new Set(sheets).size).toBe(NATIONS.length * 2)
    for (const s of sheets) {
      const [w, h] = pngSize(s)
      expect(w).toBe(h * FRAMES)
    }
  })

  it('держави власної карти отримують різні моделі й не забирають чужих', () => {
    const powers = ['X', 'GER', 'Y', 'Z']
    const got = powers.map((p) => nationOf(p, powers))
    expect(got[1]).toBe('GER')
    expect(new Set(got).size).toBe(powers.length)
  })

  it('більше семи держав і невідома держава теж мають модель', () => {
    const powers = Array.from({ length: 12 }, (_, i) => `P${i}`)
    for (const p of [...powers, 'nobody']) expect(NATIONS).toContain(nationOf(p, powers))
  })
})
