import { mkdir, mkdtemp, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { DownloadProgress, InstallKind } from '../../shared/versions'
import type { ReleasesOutcome } from './cache'
import type { FetchLike } from './download'
import type { Detach, Run } from './exec'
import { rawRelease, sha256 } from './fixtures'
import { assetNames, parseReleases, type Platform } from './releases'
import { createVersionsService } from './service'

const enc = new TextEncoder()
const files = {
  zip: enc.encode('zip-bytes'.repeat(50)),
  portable: enc.encode('portable-bytes'.repeat(40)),
  setup: enc.encode('setup-bytes'.repeat(30)),
  dmg: enc.encode('dmg-bytes'.repeat(20))
}

/** Реліз із файлами, чиї digest справді збігаються з вмістом */
function release(v: string, o: { prerelease?: boolean; only?: Array<keyof typeof files> } = {}) {
  const n = assetNames(v)
  const names = { zip: n.zip, portable: n.portable, setup: n.setup, dmg: n.dmg }
  const keys = o.only ?? (['zip', 'portable', 'setup', 'dmg'] as const)
  return rawRelease(v, { prerelease: o.prerelease, assets: keys.map((k) => ({ name: names[k], size: files[k].length, digest: `sha256:${sha256(files[k])}` })) })
}

let tmp = ''
beforeEach(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'svc-test-'))
})
afterEach(() => rm(tmp, { recursive: true, force: true }))

function setup(opts: { platform?: Platform; kind?: InstallKind; raw?: unknown[]; current?: string; offline?: boolean; hang?: boolean } = {}) {
  const platform = opts.platform ?? 'win32'
  const raw = opts.raw ?? [release('0.5.0'), release('0.4.0'), release('0.6.0', { prerelease: true })]
  const log = { detached: [] as Array<{ cmd: string; args: string[]; env: NodeJS.ProcessEnv; cwd?: string }>, runs: [] as string[][], quits: 0, opened: [] as string[], progress: [] as DownloadProgress[], fetched: [] as string[] }
  const byName = new Map<string, Uint8Array>([
    [assetNames('0.5.0').zip, files.zip], [assetNames('0.4.0').zip, files.zip],
    [assetNames('0.5.0').portable, files.portable], [assetNames('0.4.0').portable, files.portable],
    [assetNames('0.5.0').setup, files.setup], [assetNames('0.5.0').dmg, files.dmg], [assetNames('0.4.0').dmg, files.dmg]
  ])
  let corrupt = false
  const hang = opts.hang ?? false
  const fetch: FetchLike = async (url) => {
    log.fetched.push(url)
    const name = url.slice(url.lastIndexOf('/') + 1)
    const data = byName.get(name)
    if (!data) return { ok: false, status: 404, body: null, text: async () => '' }
    const bytes = corrupt ? enc.encode('x'.repeat(data.length)) : data
    const body = new ReadableStream<Uint8Array>({ start: (c) => (c.enqueue(bytes.slice(0, 10)), hang || (c.enqueue(bytes.slice(10)), c.close())) })
    return { ok: true, status: 200, body, text: async () => '' }
  }
  const run: Run = async (cmd, args) => {
    log.runs.push([cmd, ...args])
    if (cmd.endsWith('tar.exe')) await writeFile(join(args[3] ?? '', 'Diplomatych.exe'), 'exe')
    if (cmd === 'ditto') await mkdir(args[1] ?? '', { recursive: true })
    if (cmd === 'hdiutil' && args[0] === 'attach') await mkdir(join(args[args.indexOf('-mountpoint') + 1] ?? '', 'Diplomatych.app'), { recursive: true })
    return { code: 0, stderr: '' }
  }
  const detach: Detach = (cmd, args, env, cwd) => void log.detached.push({ cmd, args, env, cwd })
  const getReleases = async (): Promise<ReleasesOutcome> =>
    opts.offline ? { ok: false, error: 'offline' } : { ok: true, releases: parseReleases(raw, platform), checkedAt: 1, offline: false }
  const root = join(tmp, 'versions')
  const svc = createVersionsService({
    current: opts.current ?? '0.4.0',
    kind: opts.kind ?? 'nsis',
    platform,
    root,
    env: { PORTABLE_EXECUTABLE_FILE: 'x', PORTABLE_EXECUTABLE_DIR: 'y', KEEP: 'z' },
    tmpDir: join(tmp, 'tmp'),
    downloadsDir: join(tmp, 'downloads'),
    fetch,
    run,
    detach,
    getReleases,
    emitProgress: (p) => log.progress.push(p),
    quitThen: (fn) => {
      log.quits++
      fn()
    },
    quit: () => void log.quits++,
    openPath: async (p) => (log.opened.push(p), '')
  })
  return { svc, log, root, corrupt: () => (corrupt = true) }
}

describe('список версій', () => {
  it('віддає версії від новіших, позначає поточну, завантажену й розмір', async () => {
    const t = setup()
    expect(await t.svc.download('0.5.0')).toEqual({ ok: true })
    const l = await t.svc.list()
    expect(l.ok && l.versions.map((v) => [v.version, v.current, v.downloaded, v.available])).toEqual([
      ['0.6.0', false, false, true],
      ['0.5.0', false, true, true],
      ['0.4.0', true, false, true]
    ])
    expect(l.ok && l.versions[1]?.size).toBe(files.zip.length)
  })

  it('без інтернету показує лише завантажені версії, а без них дає помилку', async () => {
    const off = setup({ offline: true })
    expect(await off.svc.list()).toEqual({ ok: false, error: 'offline' })
    await setup().svc.download('0.5.0') // той самий tmp, отже та сама тека версій
    const l = await off.svc.list()
    expect(l).toMatchObject({ ok: true, offline: true })
    expect(l.ok && l.versions.map((v) => [v.version, v.downloaded, v.available])).toEqual([['0.5.0', true, false]])
  })
})

describe('завантаження версії', () => {
  it('Windows zip: розпаковує tar.exe без оболонки, пише ready.json, прибирає архів, шле прогрес', async () => {
    const t = setup()
    expect(await t.svc.download('0.5.0')).toEqual({ ok: true })
    const tarCall = t.log.runs[0] ?? []
    expect(tarCall[0]).toMatch(/System32.tar\.exe$/)
    expect(tarCall.slice(1, 3)).toEqual(['-xf', join(t.root, '0.5.0.dl')])
    expect(await readdir(t.root)).toEqual(['0.5.0'])
    expect((await readdir(join(t.root, '0.5.0'))).sort()).toEqual(['Diplomatych.exe', 'ready.json'])
    expect(t.log.progress.at(-1)).toEqual({ version: '0.5.0', received: files.zip.length, total: files.zip.length })
  })

  it('старий реліз без zip: portable .exe лишається як є', async () => {
    const t = setup({ raw: [release('0.4.0', { only: ['portable', 'setup'] }), release('0.5.0')], current: '0.5.0' })
    expect(await t.svc.download('0.4.0')).toEqual({ ok: true })
    expect((await readdir(join(t.root, '0.4.0'))).sort()).toEqual(['Diplomatych-Portable-0.4.0.exe', 'ready.json'])
    expect(t.log.runs).toEqual([])
  })

  it('macOS: монтує dmg лише для читання, копіює .app, відмонтовує', async () => {
    const t = setup({ platform: 'darwin', kind: 'mac' })
    expect(await t.svc.download('0.5.0')).toEqual({ ok: true })
    const cmds = t.log.runs.map((r) => r.slice(0, 2).join(' '))
    expect(cmds[0]).toBe('hdiutil attach')
    expect(t.log.runs[0]).toEqual(expect.arrayContaining(['-nobrowse', '-readonly', '-noautoopen']))
    expect(cmds).toContain('hdiutil detach')
    expect((await readdir(join(t.root, '0.5.0'))).sort()).toEqual(['Diplomatych.app', 'ready.json'])
  })

  it('хибна сума: нічого не лишається, версія не завантажена', async () => {
    const t = setup()
    t.corrupt()
    const r = await t.svc.download('0.5.0')
    expect(r.ok).toBe(false)
    expect(await readdir(t.root).catch(() => [])).toEqual([])
    expect(t.log.runs).toEqual([])
  })

  it('відмовляє для некоректної, поточної й невідомої версії', async () => {
    const t = setup()
    expect(await t.svc.download('../0.5.0')).toMatchObject({ ok: false })
    expect(await t.svc.download('0.4.0')).toMatchObject({ ok: false })
    expect(await t.svc.download('9.9.9')).toMatchObject({ ok: false })
    expect(t.log.fetched).toEqual([])
  })

  it('друге завантаження тієї ж версії одночасно відхиляється, cancel зупиняє перше', async () => {
    const t = setup({ hang: true })
    const first = t.svc.download('0.5.0')
    await new Promise((r) => setTimeout(r, 20))
    expect(await t.svc.download('0.5.0')).toMatchObject({ ok: false })
    expect(await t.svc.remove('0.5.0')).toMatchObject({ ok: false })
    t.svc.cancel('0.5.0')
    t.svc.cancel('not a version')
    expect(await first).toEqual({ ok: false, error: 'Завантаження скасовано' })
    expect(await readdir(t.root)).toEqual([])
  })
})

describe('запуск і видалення', () => {
  it('launch відмовляє для поточної й не завантаженої версії', async () => {
    const t = setup()
    expect(await t.svc.launch('0.4.0')).toMatchObject({ ok: false })
    expect(await t.svc.launch('0.5.0')).toMatchObject({ ok: false })
    expect(await t.svc.launch('..')).toMatchObject({ ok: false })
    expect(t.log.quits).toBe(0)
  })

  it('Windows: запускає exe без оболонки, у теці версії, без слідів portable, після виходу', async () => {
    const t = setup()
    await t.svc.download('0.5.0')
    expect(await t.svc.launch('0.5.0')).toEqual({ ok: true })
    expect(t.log.quits).toBe(1)
    const d = t.log.detached[0]
    expect(d?.cmd).toBe(join(t.root, '0.5.0', 'Diplomatych.exe'))
    expect(d?.cwd).toBe(dirname(d?.cmd ?? ''))
    expect(d?.env).toEqual({ KEEP: 'z' })
  })

  it('macOS: open -n -a <.app>', async () => {
    const t = setup({ platform: 'darwin', kind: 'mac' })
    await t.svc.download('0.5.0')
    await t.svc.launch('0.5.0')
    expect(t.log.detached[0]).toMatchObject({ cmd: 'open', args: ['-n', '-a', join(t.root, '0.5.0', 'Diplomatych.app')] })
  })

  it('remove видаляє завантажену версію, але не поточну й не чужі шляхи', async () => {
    const t = setup()
    await t.svc.download('0.5.0')
    expect(await t.svc.remove('0.4.0')).toMatchObject({ ok: false })
    expect(await t.svc.remove('../..')).toMatchObject({ ok: false })
    expect(await t.svc.remove('0.5.0')).toEqual({ ok: true })
    expect(await stat(join(t.root, '0.5.0')).catch(() => null)).toBeNull()
  })
})

describe('оновлення', () => {
  it('nsis: качає інсталятор у tmp, запускає тихо з --force-run і закриває гру', async () => {
    const t = setup({ kind: 'nsis' })
    expect(await t.svc.update('0.5.0')).toEqual({ ok: true })
    const d = t.log.detached[0]
    expect(d?.cmd).toBe(join(tmp, 'tmp', 'diplomatych-update', 'Diplomatych-Setup-0.5.0.exe'))
    expect(d?.args).toEqual(['--updated', '/S', '--force-run'])
    expect(d?.env['PORTABLE_EXECUTABLE_FILE']).toBeUndefined()
    expect(t.log.quits).toBe(1)
  })

  it('nsis: хибна сума інсталятора не запускається', async () => {
    const t = setup({ kind: 'nsis' })
    t.corrupt()
    expect(await t.svc.update('0.5.0')).toMatchObject({ ok: false })
    expect(t.log.detached).toEqual([])
    expect(t.log.quits).toBe(0)
    expect(await readdir(join(tmp, 'tmp', 'diplomatych-update'))).toEqual([])
  })

  it('portable: завантажує нову версію в теку версій, гру не закриває', async () => {
    const t = setup({ kind: 'portable' })
    expect(await t.svc.update('0.5.0')).toEqual({ ok: true })
    expect(await readdir(t.root)).toEqual(['0.5.0'])
    expect(t.log.quits).toBe(0)
    expect(t.log.detached).toEqual([])
  })

  it('mac: качає .dmg у «Завантаження» й відкриває його', async () => {
    const t = setup({ platform: 'darwin', kind: 'mac' })
    expect(await t.svc.update('0.5.0')).toEqual({ ok: true })
    expect(t.log.opened).toEqual([join(tmp, 'downloads', 'Diplomatych-0.5.0-mac.dmg')])
  })

  it('dev, не новіша, тестова чи невідома версії відхиляються', async () => {
    expect((await setup({ kind: 'dev' }).svc.update('0.5.0'))).toEqual({ ok: false, error: 'Оновлення працює лише у зібраній грі' })
    const t = setup()
    for (const v of ['0.4.0', '0.3.0', '9.9.9', 'x', '0.6.0']) expect(await t.svc.update(v), v).toMatchObject({ ok: false })
    expect(t.log.fetched).toEqual([])
  })
})
