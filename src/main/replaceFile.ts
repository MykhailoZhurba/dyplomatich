import { renameSync, writeFileSync } from 'node:fs'

/**
 * Замінює файл через тимчасовий: обрив посеред запису не псує попередній вміст. `flush` чекає, доки дані справді
 * лягли на диск: без нього після зникнення живлення нова назва вже є, а файл може бути порожній.
 */
export function replaceFile(path: string, text: string): void {
  writeFileSync(`${path}.tmp`, text, { encoding: 'utf8', flush: true })
  renameSync(`${path}.tmp`, path)
}
