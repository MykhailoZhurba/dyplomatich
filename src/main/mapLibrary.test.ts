import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { canonicalJson, isCustomMapId } from '../shared/customMap'
import { MAPS } from '../shared/maps'
import europeDef from '../../maps/europe/map.json'
import { fileLibrary } from './mapLibrary'
import { customMapId } from './mapHash'

const dirs: string[] = []
const tmp = (): string => {
  const d = mkdtempSync(join(tmpdir(), 'dyp-maps-'))
  dirs.push(d)
  return d
}
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})

const bundle = { map: europeDef, view: MAPS['europe']!.view }
const text = JSON.stringify(bundle)

describe('id власної карти', () => {
  it('однаковий вміст дає однаковий id незалежно від порядку ключів, інший вміст другий', () => {
    const reordered = { view: bundle.view, map: { ...bundle.map, id: bundle.map.id } }
    const a = customMapId(bundle as never)
    expect(a).toMatch(/^c-[0-9a-f]{16}$/)
    expect(isCustomMapId(a)).toBe(true)
    expect(customMapId(reordered as never)).toBe(a)
    expect(customMapId({ ...bundle, map: { ...bundle.map, id: 'other' } } as never)).not.toBe(a)
  })
  it('canonicalJson сортує ключі на будь-якій глибині', () => {
    expect(canonicalJson({ b: [{ z: 1, a: 2 }], a: 1 })).toBe('{"a":1,"b":[{"a":2,"z":1}]}')
  })
  it.each(['europe', 'c-xyz', 'c-0123456789abcde', 'c-0123456789abcdef0', '../c-0123456789abcdef', 'c-0123456789ABCDEF'])('isCustomMapId відхиляє %s', (id) => {
    expect(isCustomMapId(id)).toBe(false)
  })
})

describe('бібліотека власних карт', () => {
  it('додає карту, читає її й показує в списку', () => {
    const lib = fileLibrary(tmp())
    const r = lib.add(text, '  Моя Європа ')
    expect(r.ok).toBe(true)
    const id = r.ok ? r.id! : ''
    expect(id).toBe(customMapId(bundle as never))
    expect(lib.list()).toEqual([{ id, title: 'Моя Європа', powers: 7, provinces: europeDef.provinces.length }])
    const got = lib.get(id)
    expect(got?.title).toBe('Моя Європа')
    expect(got?.map.id).toBe(europeDef.id)
  })
  it('без назви береться id карти, а назва з файлу теж підходить', () => {
    const lib = fileLibrary(tmp())
    lib.add(text)
    expect(lib.list()[0]?.title).toBe(europeDef.id)
    const other = fileLibrary(tmp())
    other.add(JSON.stringify({ title: 'З файлу', ...bundle }))
    expect(other.list()[0]?.title).toBe('З файлу')
  })
  it('повторне додавання тієї самої карти не дублює її', () => {
    const lib = fileLibrary(tmp())
    lib.add(text, 'Перша')
    lib.add(text, 'Друга')
    expect(lib.list().map((m) => m.title)).toEqual(['Перша'])
  })
  it('відхиляє карту з помилками, погану назву й зіпсований JSON', () => {
    const lib = fileLibrary(tmp())
    const broken = { ...bundle, map: { ...bundle.map, startUnits: [] } }
    expect(lib.add(JSON.stringify(broken))).toMatchObject({ ok: false, issue: { code: 'noStartUnit' } })
    expect(lib.add(text, 'nigga')).toMatchObject({ ok: false, issue: { code: 'badTitle' } })
    expect(lib.add('{oops')).toMatchObject({ ok: false, issue: { code: 'badJson' } })
    expect(lib.list()).toEqual([])
  })
  it('список пропускає зіпсовані, підмінені й чужі файли', () => {
    const dir = tmp()
    const lib = fileLibrary(dir)
    const r = lib.add(text, 'Добра')
    const id = r.ok ? r.id! : ''
    writeFileSync(join(dir, 'c-0000000000000000.json'), '{oops', 'utf8')
    writeFileSync(join(dir, 'c-1111111111111111.json'), '{"v":1}', 'utf8')
    writeFileSync(join(dir, 'notes.json'), '{}', 'utf8')
    // вміст не відповідає id (карту підмінили)
    const saved = JSON.parse(readFileSync(join(dir, `${id}.json`), 'utf8'))
    saved.map.id = 'tampered'
    writeFileSync(join(dir, 'c-2222222222222222.json'), JSON.stringify({ ...saved, id: 'c-2222222222222222' }), 'utf8')
    expect(lib.list().map((m) => m.id)).toEqual([id])
    expect(lib.get('c-0000000000000000')).toBeNull()
  })
  it('видаляє карту', () => {
    const dir = tmp()
    const lib = fileLibrary(dir)
    const r = lib.add(text)
    lib.remove(r.ok ? r.id! : '')
    expect(lib.list()).toEqual([])
    expect(readdirSync(dir)).toEqual([])
  })
  it('id зі слешами й крапками не доходить до диска', () => {
    const dir = tmp()
    mkdirSync(join(dir, 'secret'))
    const evil = join(dir, 'secret', 'x.json')
    writeFileSync(evil, 'keep', 'utf8')
    const lib = fileLibrary(join(dir, 'maps'))
    for (const id of ['../secret/x', '../../secret/x', '..', '', 'c-../secret/x']) {
      expect(lib.get(id)).toBeNull()
      lib.remove(id)
    }
    expect(readFileSync(evil, 'utf8')).toBe('keep')
  })
})
