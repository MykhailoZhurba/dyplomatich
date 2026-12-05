import { BrowserWindow, dialog, ipcMain } from 'electron'
import { readFile, stat, writeFile } from 'node:fs/promises'
import { MAP_FILE_MAX_BYTES } from '../shared/mapFile'
import type { Result } from '../shared/api'

const FILTERS = [{ name: 'Карта Diplomatych (JSON)', extensions: ['json'] }]
const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: e instanceof Error ? e.message : 'Невідома помилка' })

/** Файли редактора карт: шлях вибирає лише користувач через системний діалог, renderer шляхів не передає */
export function registerMapFiles(win: BrowserWindow): void {
  ipcMain.handle('mapFile:save', async (_e, o: { text?: unknown; name?: unknown }): Promise<Result<{ saved: boolean }>> => {
    if (typeof o?.text !== 'string' || Buffer.byteLength(o.text) > MAP_FILE_MAX_BYTES) return { ok: false, error: 'Файл завеликий' }
    const name = typeof o.name === 'string' && /^[\w.-]{1,64}$/.test(o.name) ? o.name : 'map.json'
    try {
      const r = await dialog.showSaveDialog(win, { defaultPath: name, filters: FILTERS })
      if (r.canceled || !r.filePath) return { ok: true, saved: false }
      await writeFile(r.filePath, o.text, 'utf8')
      return { ok: true, saved: true }
    } catch (e) {
      return fail(e)
    }
  })
  ipcMain.handle('mapFile:open', async (): Promise<Result<{ text?: string }>> => {
    try {
      const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: FILTERS })
      const path = r.filePaths[0]
      if (r.canceled || !path) return { ok: true }
      if ((await stat(path)).size > MAP_FILE_MAX_BYTES) return { ok: false, error: 'Файл завеликий (понад 20 МБ)' }
      return { ok: true, text: await readFile(path, 'utf8') }
    } catch (e) {
      return fail(e)
    }
  })
}
