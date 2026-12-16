import { ipcMain } from 'electron'
import type { StatsStore } from './statsStore'

/** IPC статистики: файл читає й пише лише main, renderer отримує готові записи (аргументів немає, перевіряти нічого) */
export function registerStats(store: StatsStore): void {
  ipcMain.handle('stats:list', () => store.list())
  ipcMain.handle('stats:clear', () => {
    store.clear()
    return { ok: true }
  })
}
