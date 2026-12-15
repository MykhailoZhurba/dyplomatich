import { BrowserWindow, ipcMain } from 'electron'
import type { Result } from '../shared/api'
import { FILE_MAX_BYTES, saveTextFile } from './files'

/** Звіт про помилку: шлях вибирає лише користувач через системний діалог, мережі немає */
export function registerReportFile(win: BrowserWindow): void {
  ipcMain.handle('report:save', async (_e, o: { text?: unknown; name?: unknown }): Promise<Result<{ saved: boolean }>> => {
    if (typeof o?.text !== 'string' || Buffer.byteLength(o.text) > FILE_MAX_BYTES) return { ok: false, error: 'Файл завеликий' }
    const name = typeof o.name === 'string' && /^[\w.-]{1,64}$/.test(o.name) ? o.name : 'diplomatych-report.json'
    return saveTextFile(win, o.text, name, 'Diplomatych report (JSON)')
  })
}
