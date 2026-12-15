import { BrowserWindow, ipcMain } from 'electron'
import { MAP_FILE_MAX_BYTES } from '../shared/mapFile'
import type { Result } from '../shared/api'
import { openTextFile, saveTextFile } from './files'

const FILTER = 'Карта Diplomatych (JSON)'

/** Файли редактора карт: шлях вибирає лише користувач через системний діалог, renderer шляхів не передає */
export function registerMapFiles(win: BrowserWindow): void {
  ipcMain.handle('mapFile:save', async (_e, o: { text?: unknown; name?: unknown }): Promise<Result<{ saved: boolean }>> => {
    if (typeof o?.text !== 'string' || Buffer.byteLength(o.text) > MAP_FILE_MAX_BYTES) return { ok: false, error: 'Файл завеликий' }
    const name = typeof o.name === 'string' && /^[\w.-]{1,64}$/.test(o.name) ? o.name : 'map.json'
    return saveTextFile(win, o.text, name, FILTER)
  })
  ipcMain.handle('mapFile:open', (): Promise<Result<{ text?: string }>> => openTextFile(win, FILTER, MAP_FILE_MAX_BYTES))
}
