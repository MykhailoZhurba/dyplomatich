import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { READY_FILE, isInside, listDownloaded, readReady, removeVersionFiles, versionDir, versionsRoot, writeReady } from './store'

let root = ''
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'store-test-'))
})
afterEach(() => rm(root, { recursive: true, force: true }))

describe('тека версій', () => {
  it('Windows: LOCALAPPDATA, а без нього userData; mac і linux: userData', () => {
    expect(versionsRoot({ platform: 'win32', localAppData: 'L', userData: 'U' })).toBe(join('L', 'Diplomatych', 'versions'))
    expect(versionsRoot({ platform: 'win32', userData: 'U' })).toBe(join('U', 'versions'))
    expect(versionsRoot({ platform: 'darwin', localAppData: 'L', userData: 'U' })).toBe(join('U', 'versions'))
  })

  it('шлях будується лише з перевіреного номера версії', () => {
    expect(versionDir(root, '0.4.0')).toBe(join(root, '0.4.0'))
    for (const bad of ['..', '../x', '0.4.0/../..', '', '/etc', 'C:\\x', '0.4']) expect(() => versionDir(root, bad)).toThrow()
  })

  it('isInside не пускає ні вихід нагору, ні сам корінь, ні сусідню теку з тим самим префіксом', () => {
    expect(isInside(root, join(root, '0.4.0'))).toBe(true)
    expect(isInside(root, join(root, '0.4.0', '..', '..'))).toBe(false)
    expect(isInside(root, root)).toBe(false)
    expect(isInside(root, root + '-other')).toBe(false)
  })

  it('версія завантажена лише з позначкою ready.json і існуючим файлом запуску', async () => {
    const dir = versionDir(root, '0.4.0')
    await mkdir(dir)
    await writeFile(join(dir, 'Diplomatych.exe'), 'x')
    expect(await readReady(dir)).toBeNull()
    await writeReady(dir, { kind: 'zip', entry: 'Diplomatych.exe' })
    expect(await readReady(dir)).toEqual({ kind: 'zip', entryPath: join(dir, 'Diplomatych.exe') })
  })

  it('позначка з небезпечним чи неіснуючим шляхом не береться', async () => {
    const dir = versionDir(root, '0.4.0')
    await mkdir(dir)
    await writeFile(join(root, 'secret.exe'), 'x')
    for (const entry of ['../secret.exe', join(root, 'secret.exe'), '', 'nope.exe']) {
      await writeFile(join(dir, READY_FILE), JSON.stringify({ kind: 'zip', entry }))
      expect(await readReady(dir), entry).toBeNull()
    }
    await writeFile(join(dir, READY_FILE), JSON.stringify({ kind: 'sh', entry: 'a' }))
    expect(await readReady(dir)).toBeNull()
    await writeFile(join(dir, READY_FILE), '{broken')
    expect(await readReady(dir)).toBeNull()
  })

  it('listDownloaded показує повні версії, прибирає недокачане й не чіпає те, що качається', async () => {
    const ok = versionDir(root, '0.5.0')
    await mkdir(ok)
    await writeFile(join(ok, 'Diplomatych.exe'), 'x')
    await writeReady(ok, { kind: 'zip', entry: 'Diplomatych.exe' })
    await mkdir(versionDir(root, '0.4.0'))
    await writeFile(join(root, '0.3.0.dl.part'), 'junk')
    await mkdir(versionDir(root, '0.6.0'))
    await mkdir(join(root, 'not-a-version'))
    const set = await listDownloaded(root, new Set(['0.6.0']))
    expect([...set]).toEqual(['0.5.0'])
    const { readdir } = await import('node:fs/promises')
    expect((await readdir(root)).sort()).toEqual(['0.5.0', '0.6.0', 'not-a-version'])
  })

  it('removeVersionFiles видаляє теку й залишки, але лише всередині кореня', async () => {
    const dir = versionDir(root, '0.4.0')
    await mkdir(dir)
    await writeFile(join(dir, 'a'), 'x')
    await writeFile(`${dir}.dl`, 'x')
    await removeVersionFiles(root, '0.4.0')
    expect((await listDownloaded(root)).size).toBe(0)
    await expect(removeVersionFiles(root, '../x')).rejects.toThrow()
  })
})
