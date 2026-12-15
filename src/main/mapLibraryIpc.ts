import { BrowserWindow, ipcMain } from 'electron'
import { MAP_LIMITS } from '../shared/mapCheck'
import { isCustomMapId } from '../shared/customMap'
import type { MapAddResult, MapGetResult, Result } from '../shared/api'
import { openTextFile } from './files'
import type { MapLibrary } from './mapLibrary'

const FILTER = 'Карта Diplomatych (JSON)'
const MAX_BYTES = MAP_LIMITS.jsonLength * 4 // байти UTF-8 проти символів у перевірці розміру

/** IPC бібліотеки карт: аргументи від renderer не довіряємо, файл імпорту читає main і вміст у renderer не передає */
export function registerMapLibrary(win: BrowserWindow, lib: MapLibrary): void {
  ipcMain.handle('maps:list', () => lib.list())
  ipcMain.handle('maps:get', (_e, id: unknown): MapGetResult => {
    const m = isCustomMapId(id) ? lib.get(id) : null
    return m ? { ok: true, ...m } : { ok: false, error: 'Карту не знайдено' }
  })
  ipcMain.handle('maps:import', async (): Promise<MapAddResult | { ok: true; id?: undefined }> => {
    const r = await openTextFile(win, FILTER, MAX_BYTES)
    if (!r.ok) return r
    return r.text === undefined ? { ok: true } : lib.add(r.text)
  })
  ipcMain.handle('maps:add', (_e, o: { text?: unknown; title?: unknown }): MapAddResult => {
    if (typeof o?.text !== 'string') return { ok: false, error: 'Некоректна карта' }
    return lib.add(o.text, o.title)
  })
  ipcMain.handle('maps:remove', (_e, id: unknown): Result => {
    if (!isCustomMapId(id)) return { ok: false, error: 'Некоректний id карти' }
    lib.remove(id)
    return { ok: true }
  })
}
