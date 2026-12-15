import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { SavedGame, SessionStore } from './session'

const GAME_FILE = 'net-game.json'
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

/** Збережена партія й токени гравця у теці даних застосунку (%APPDATA% на Windows) */
export function fileStore(dir: string): SessionStore {
  mkdirSync(dir, { recursive: true })
  const gamePath = join(dir, GAME_FILE)
  const tokensPath = join(dir, TOKENS_FILE)
  const tokens = (): [string, string][] => {
    const t = readJson(tokensPath)
    return Array.isArray(t) ? t.filter((x): x is [string, string] => Array.isArray(x) && typeof x[0] === 'string' && typeof x[1] === 'string') : []
  }
  return {
    loadGame: () => {
      const g = readJson(gamePath)
      return g && typeof g === 'object' && 'host' in g ? (g as SavedGame) : null
    },
    saveGame: (g) => writeJson(gamePath, g),
    token: (code) => tokens().find(([c]) => c === code)?.[1],
    setToken: (code, token) => writeJson(tokensPath, [...tokens().filter(([c]) => c !== code), [code, token]].slice(-MAX_TOKENS))
  }
}
