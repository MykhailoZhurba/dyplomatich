import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/** Windows не розрізняє регістр: `examples.ts` і `Examples.tsx` там один модуль `./Examples`, і збірка exe падає */
function clashes(dir: string): string[] {
  const seen = new Map<string, string>()
  const out: string[] = []
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) {
      out.push(...clashes(join(dir, e.name)))
      continue
    }
    const key = e.name.replace(/\.(tsx?|mjs|js)$/, '').toLowerCase()
    const prev = seen.get(key)
    if (prev && prev !== e.name) out.push(`${join(dir, prev)} ↔ ${e.name}`)
    seen.set(key, e.name)
  }
  return out
}

describe('імена файлів', () => {
  it('у src немає файлів, що відрізняються лише регістром чи розширенням', () => {
    expect(clashes('src')).toEqual([])
  })
})
