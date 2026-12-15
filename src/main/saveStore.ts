import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { isSaveId, parseSavedGame, type SavedGame, type SessionStore } from './session'

/** Єдине збереження старих версій: при першому відкритті переїздить у net-saves */
const LEGACY_FILE = 'net-game.json'
const SAVES_DIR = 'net-saves'
const TOKENS_FILE = 'net-tokens.json'
/** Скільки кодів запрошення пам'ятати: старі ігри забуваються */
const MAX_TOKENS = 50

const readJson = (path: string): unknown => {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return null
  }
}

/** Запис через тимчасовий файл: обрив посеред запису не псує попереднє збереження */
const writeJson = (path: string, data: unknown): void => {
  try {
    writeFileSync(`${path}.tmp`, JSON.stringify(data), 'utf8')
    renameSync(`${path}.tmp`, path)
  } catch (e) {
    console.error('Не вдалося зберегти', path, e)
  }
}

/** Збережені партії (по файлу на гру) й токени гравця у теці даних застосунку (%APPDATA% на Windows) */
export function fileStore(dir: string): SessionStore {
  const savesDir = join(dir, SAVES_DIR)
  mkdirSync(savesDir, { recursive: true })
  const tokensPath = join(dir, TOKENS_FILE)
  // id перевіряється перед кожним зверненням до диска: з нього будується ім'я файлу
  const slot = (id: string): string | null => (isSaveId(id) ? join(savesDir, `${id}.json`) : null)
  const load = (id: string): SavedGame | null => {
    const path = slot(id)
    const g = path ? parseSavedGame(readJson(path)) : null
    return g?.id === id ? g : null
  }
  migrateLegacy(dir, savesDir)
  const tokens = (): [string, string][] => {
    const t = readJson(tokensPath)
    return Array.isArray(t) ? t.filter((x): x is [string, string] => Array.isArray(x) && typeof x[0] === 'string' && typeof x[1] === 'string') : []
  }
  return {
    listGames: () =>
      readdirSync(savesDir)
        .filter((f) => f.endsWith('.json'))
        .flatMap((f) => load(f.slice(0, -5)) ?? []),
    loadGame: load,
    saveGame: (g) => {
      const path = slot(g.id)
      if (path) writeJson(path, g)
    },
    deleteGame: (id) => {
      const path = slot(id)
      if (path) rmSync(path, { force: true })
    },
    token: (code) => tokens().find(([c]) => c === code)?.[1],
    setToken: (code, token) => writeJson(tokensPath, [...tokens().filter(([c]) => c !== code), [code, token]].slice(-MAX_TOKENS))
  }
}

/** Одне збереження старої версії стає слотом у net-saves, а сам файл лишається як .bak */
function migrateLegacy(dir: string, savesDir: string): void {
  const old = join(dir, LEGACY_FILE)
  if (!existsSync(old)) return
  const raw = readJson(old)
  const savedAt = raw && typeof raw === 'object' && 'savedAt' in raw ? raw.savedAt : undefined
  const g = parseSavedGame(raw && typeof raw === 'object' ? { id: `legacy${savedAt}`, ...raw } : null)
  if (!g) return
  const path = join(savesDir, `${g.id}.json`)
  if (!existsSync(path)) writeJson(path, g)
  if (existsSync(path)) renameSync(old, `${old}.bak`) // не вдалося записати слот: старий файл лишається
}
