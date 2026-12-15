import { BrowserWindow, dialog } from 'electron'
import { readFile, stat, writeFile } from 'node:fs/promises'
import type { Result } from '../shared/api'

/** Спільний ліміт розміру файлів, які застосунок читає з диска */
export const FILE_MAX_BYTES = 20 * 1024 * 1024

export const failure = (e: unknown): { ok: false; error: string } => ({ ok: false, error: e instanceof Error ? e.message : 'Невідома помилка' })

/** Зберегти текст у файл, який користувач обрав у системному діалозі (шлях renderer не передає) */
export async function saveTextFile(win: BrowserWindow, text: string, defaultName: string, filterName: string): Promise<Result<{ saved: boolean }>> {
  try {
    const r = await dialog.showSaveDialog(win, { defaultPath: defaultName, filters: [{ name: filterName, extensions: ['json'] }] })
    if (r.canceled || !r.filePath) return { ok: true, saved: false }
    await writeFile(r.filePath, text, 'utf8')
    return { ok: true, saved: true }
  } catch (e) {
    return failure(e)
  }
}

/** Прочитати текстовий файл, який користувач обрав у діалозі. `text` відсутній, якщо діалог закрито */
export async function openTextFile(win: BrowserWindow, filterName: string, maxBytes = FILE_MAX_BYTES): Promise<Result<{ text?: string }>> {
  try {
    const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: filterName, extensions: ['json'] }] })
    const path = r.filePaths[0]
    if (r.canceled || !path) return { ok: true }
    if ((await stat(path)).size > maxBytes) return { ok: false, error: 'Файл завеликий (понад 20 МБ)' }
    return { ok: true, text: await readFile(path, 'utf8') }
  } catch (e) {
    return failure(e)
  }
}
