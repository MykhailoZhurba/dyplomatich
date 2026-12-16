import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Run } from './exec'
import { extractDmg, extractZip, findEntry } from './extract'

let dir = ''
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'extract-test-'))
})
afterEach(() => rm(dir, { recursive: true, force: true }))

describe('розпакування', () => {
  it('findEntry шукає не глибше двох рівнів і тільки за точною назвою', async () => {
    await mkdir(join(dir, 'a', 'b'), { recursive: true })
    await writeFile(join(dir, 'a', 'b', 'Diplomatych.exe'), 'x')
    expect(await findEntry(dir, 'Diplomatych.exe')).toBe(join('a', 'b', 'Diplomatych.exe'))
    expect(await findEntry(dir, 'diplomatych.exe')).toBeNull()
    await mkdir(join(dir, 'x', 'y', 'z'), { recursive: true })
    await writeFile(join(dir, 'x', 'y', 'z', 'deep.exe'), 'x')
    expect(await findEntry(dir, 'deep.exe')).toBeNull()
    expect(await findEntry(join(dir, 'nope'), 'a')).toBeNull()
  })

  it('zip: викликає tar.exe з SystemRoot без оболонки, помилку перетворює на текст', async () => {
    const calls: string[][] = []
    const ok: Run = async (c, a) => (calls.push([c, ...a]), { code: 0, stderr: '' })
    await extractZip(ok, 'C:\\t\\a.zip', 'C:\\v\\0.5.0', 'D:\\Win')
    expect(calls[0]).toEqual([join('D:\\Win', 'System32', 'tar.exe'), '-xf', 'C:\\t\\a.zip', '-C', 'C:\\v\\0.5.0'])
    const bad: Run = async () => ({ code: 1, stderr: 'broken archive' })
    await expect(extractZip(bad, 'a.zip', 'd')).rejects.toThrow('broken archive')
  })

  it('dmg: відмонтовує образ навіть коли копіювання не вдалось, а при невдалому detach пробує -force', async () => {
    const calls: string[][] = []
    const run: Run = async (cmd, args) => {
      calls.push([cmd, ...args])
      if (cmd === 'hdiutil' && args[0] === 'attach') await mkdir(join(args[args.indexOf('-mountpoint') + 1] ?? '', 'Diplomatych.app'), { recursive: true })
      if (cmd === 'ditto') return { code: 1, stderr: 'disk full' }
      if (cmd === 'hdiutil' && args[0] === 'detach' && !args.includes('-force')) return { code: 1, stderr: 'busy' }
      return { code: 0, stderr: '' }
    }
    await expect(extractDmg(run, 'a.dmg', dir)).rejects.toThrow('disk full')
    expect(calls.filter((c) => c[1] === 'detach').map((c) => c.includes('-force'))).toEqual([false, true])
  })

  it('dmg без Diplomatych.app дає помилку і теж відмонтовується', async () => {
    const calls: string[][] = []
    const run: Run = async (cmd, args) => (calls.push([cmd, ...args]), { code: 0, stderr: '' })
    await expect(extractDmg(run, 'a.dmg', dir)).rejects.toThrow('Diplomatych.app')
    expect(calls.some((c) => c[1] === 'detach')).toBe(true)
  })
})
