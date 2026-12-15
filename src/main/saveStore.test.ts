import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { GameHost } from './host'
import { MAPS } from '../shared/maps'
import { fileStore } from './saveStore'
import type { SavedGame } from './session'

const dirs: string[] = []
const tmp = (): string => {
  const d = mkdtempSync(join(tmpdir(), 'dyp-saves-'))
  dirs.push(d)
  return d
}
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})

const game = (id: string, savedAt = 1700000000000): SavedGame => {
  const host = new GameHost({ map: MAPS['demo']!.map, mapId: 'demo', password: 'pw' })
  return { id, host: host.snapshot(), name: 'Хост', savedAt }
}

describe('сховище збережень на диску', () => {
  it('кожна гра лежить у своєму файлі net-saves/<id>.json', () => {
    const dir = tmp()
    const s = fileStore(dir)
    s.saveGame(game('slot-one'))
    s.saveGame(game('slot-two'))
    expect(readdirSync(join(dir, 'net-saves')).sort()).toEqual(['slot-one.json', 'slot-two.json'])
    expect(s.listGames().map((g) => g.id).sort()).toEqual(['slot-one', 'slot-two'])
    expect(s.loadGame('slot-one')?.name).toBe('Хост')
    s.deleteGame('slot-one')
    expect(s.listGames().map((g) => g.id)).toEqual(['slot-two'])
  })

  it('пошкоджені й чужі файли пропускаються у списку', () => {
    const dir = tmp()
    const s = fileStore(dir)
    s.saveGame(game('good-one'))
    writeFileSync(join(dir, 'net-saves', 'broken-1.json'), '{oops', 'utf8')
    writeFileSync(join(dir, 'net-saves', 'wrongshape.json'), '{"host":{"v":1}}', 'utf8')
    // файл під чужою id не вважається збереженням
    writeFileSync(join(dir, 'net-saves', 'other-id.json'), JSON.stringify(game('good-one')), 'utf8')
    expect(s.listGames().map((g) => g.id)).toEqual(['good-one'])
    expect(s.loadGame('other-id')).toBeNull()
  })

  it('id зі слешами й крапками не доходить до диска', () => {
    const dir = tmp()
    mkdirSync(join(dir, 'secret'))
    const evil = join(dir, 'secret', 'x.json')
    writeFileSync(evil, JSON.stringify(game('abcdef')), 'utf8')
    const s = fileStore(join(dir, 'data'))
    for (const id of ['../../secret/x', '../secret/x', 'a/b/c/d/e', '..', '', 'x'.repeat(41)]) {
      expect(s.loadGame(id)).toBeNull()
      s.deleteGame(id)
      s.saveGame(game(id))
    }
    expect(existsSync(evil)).toBe(true)
    expect(readdirSync(join(dir, 'data', 'net-saves'))).toEqual([])
  })

  it('старе net-game.json переїздить у слот один раз, а файл стає .bak', () => {
    const dir = tmp()
    const old: Omit<SavedGame, 'id'> = { ...game('x'), savedAt: 1700000000123 }
    delete (old as Partial<SavedGame>).id
    writeFileSync(join(dir, 'net-game.json'), JSON.stringify(old), 'utf8')
    const s = fileStore(dir)
    expect(existsSync(join(dir, 'net-game.json'))).toBe(false)
    expect(existsSync(join(dir, 'net-game.json.bak'))).toBe(true)
    expect(s.listGames().map((g) => g.id)).toEqual(['legacy1700000000123'])
    // повторне відкриття нічого не дублює
    s.saveGame({ ...s.loadGame('legacy1700000000123')!, name: 'Змінено' })
    expect(fileStore(dir).loadGame('legacy1700000000123')?.name).toBe('Змінено')
    expect(readdirSync(join(dir, 'net-saves'))).toHaveLength(1)
  })

  it('непридатне старе збереження лишається на місці', () => {
    const dir = tmp()
    writeFileSync(join(dir, 'net-game.json'), '{"host":1}', 'utf8')
    expect(fileStore(dir).listGames()).toEqual([])
    expect(existsSync(join(dir, 'net-game.json'))).toBe(true)
  })

  it('токени гравця переживають міграцію й перевідкриття', () => {
    const dir = tmp()
    fileStore(dir).setToken('DYP2-code', 'tok')
    writeFileSync(join(dir, 'net-game.json'), JSON.stringify({ ...game('x'), id: undefined }), 'utf8')
    const s = fileStore(dir)
    expect(s.token('DYP2-code')).toBe('tok')
    expect(JSON.parse(readFileSync(join(dir, 'net-tokens.json'), 'utf8'))).toEqual([['DYP2-code', 'tok']])
  })
})
