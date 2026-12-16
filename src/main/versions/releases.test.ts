import { describe, expect, it } from 'vitest'
import { NOTES_MAX } from '../../shared/versions'
import { rawRelease } from './fixtures'
import { assetNames, downloadPrefix, parseReleases } from './releases'

const d = (v: string) => `sha256:${v.repeat(64).slice(0, 64)}`

describe('розбір релізів GitHub', () => {
  it('вибирає файли для Windows за точною назвою: zip переважає portable, є інсталятор', () => {
    const [r] = parseReleases([rawRelease('0.5.0')], 'win32')
    expect(r?.file).toMatchObject({ kind: 'zip', name: 'Diplomatych-0.5.0-win.zip', sha256: 'a'.repeat(64) })
    expect(r?.installer?.name).toBe('Diplomatych-Setup-0.5.0.exe')
    expect(r?.url).toBe('https://github.com/MykhailoZhurba/dyplomatich/releases/tag/v0.5.0')
    expect(r?.date).toBe('2026-12-10T10:00:00.000Z')
  })

  it('для старих релізів без zip бере portable .exe', () => {
    const n = assetNames('0.4.0')
    const [r] = parseReleases([rawRelease('0.4.0', { assets: [{ name: n.setup }, { name: n.portable }] })], 'win32')
    expect(r?.file).toMatchObject({ kind: 'portable-exe', name: 'Diplomatych-Portable-0.4.0.exe' })
  })

  it('на macOS бере .dmg, на Windows його ігнорує, на Linux нічого', () => {
    const n = assetNames('0.4.0')
    const raw = rawRelease('0.4.0', { assets: [{ name: n.setup }, { name: n.dmg }] })
    expect(parseReleases([raw], 'darwin')[0]?.file).toMatchObject({ kind: 'dmg', name: n.dmg })
    expect(parseReleases([raw], 'darwin')[0]?.installer).toBeUndefined()
    expect(parseReleases([raw], 'win32')[0]?.file).toBeUndefined()
    expect(parseReleases([raw], 'linux')[0]?.file).toBeUndefined()
  })

  it('пропускає чернетки й теги не у форматі vX.Y.Z', () => {
    const out = parseReleases(
      [rawRelease('0.1.0', { draft: true }), rawRelease('0.2.0', { tag: 'v0.2.0-rc1' }), rawRelease('0.3.0', { tag: '0.3.0' }), rawRelease('0.4.0', { tag: 'nightly' }), rawRelease('0.5.0')],
      'win32'
    )
    expect(out.map((r) => r.version)).toEqual(['0.5.0'])
  })

  it('файл з чужою адресою, без digest, з хибним digest чи розміром вважається недоступним', () => {
    const n = assetNames('0.5.0')
    const cases = [
      { name: n.zip, url: `https://evil.example/releases/download/v0.5.0/${n.zip}` },
      { name: n.zip, url: `https://github.com/Other/repo/releases/download/v0.5.0/${n.zip}` },
      { name: n.zip, url: downloadPrefix('0.4.0') + n.zip },
      { name: n.zip, digest: '' },
      { name: n.zip, digest: `md5:${'a'.repeat(32)}` },
      { name: n.zip, digest: `sha256:${'A'.repeat(64)}` },
      { name: n.zip, digest: `sha256:${'a'.repeat(63)}` },
      { name: n.zip, size: 0 },
      { name: n.zip, size: 1.5 },
      { name: n.zip, size: 400 * 1024 * 1024 + 1 },
      { name: n.zip + '.blockmap' },
      { name: 'Diplomatych-0.5.0-win.ZIP' }
    ]
    for (const c of cases) {
      const [r] = parseReleases([rawRelease('0.5.0', { assets: [c] })], 'win32')
      expect(r, JSON.stringify(c)).toBeDefined()
      expect(r?.file, JSON.stringify(c)).toBeUndefined()
    }
  })

  it('digest і розмір на межі допустимого приймає', () => {
    const n = assetNames('0.5.0')
    const [r] = parseReleases([rawRelease('0.5.0', { assets: [{ name: n.zip, size: 400 * 1024 * 1024, digest: d('0') }] })], 'win32')
    expect(r?.file?.size).toBe(400 * 1024 * 1024)
    expect(r?.file?.sha256).toBe('0'.repeat(64))
  })

  it('сортує від новіших до старіших, порівнюючи числа, і прибирає дублі', () => {
    const out = parseReleases([rawRelease('0.4.0'), rawRelease('0.10.0'), rawRelease('0.9.2'), rawRelease('0.4.0'), rawRelease('1.0.0')], 'win32')
    expect(out.map((r) => r.version)).toEqual(['1.0.0', '0.10.0', '0.9.2', '0.4.0'])
  })

  it('позначає тестові версії й обрізає опис до NOTES_MAX', () => {
    const [r] = parseReleases([rawRelease('0.5.0', { prerelease: true, body: `  ${'я'.repeat(NOTES_MAX + 500)}  ` })], 'win32')
    expect(r?.prerelease).toBe(true)
    expect(r?.notes).toHaveLength(NOTES_MAX)
    expect(parseReleases([rawRelease('0.5.0', { body: null })], 'win32')[0]?.notes).toBe('')
  })

  it('не падає на сміттєвому вході', () => {
    for (const junk of [null, undefined, 42, 'x', {}, [null, 1, 'a', [], { tag_name: 5 }, { tag_name: 'v1.2.3', assets: 'no' }]]) {
      expect(() => parseReleases(junk, 'win32')).not.toThrow()
    }
    expect(parseReleases([{ tag_name: 'v1.2.3', assets: 'no' }], 'win32')[0]?.file).toBeUndefined()
  })
})
