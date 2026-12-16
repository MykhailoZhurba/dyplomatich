import { existsSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { MAX_HOST_RECORDS, parseStats, STATS_MAX_BYTES, upsertRecord, type GameRecord } from '../shared/stats'

const FILE = 'stats.json'

/** Статистика мережевих партій на ПК хоста */
export interface StatsStore {
  list(): GameRecord[]
  add(rec: GameRecord): void
  clear(): void
}

/** Зіпсований файл не губимо: лишаємо поруч як `.bak` (попередня копія замінюється) і починаємо з порожнього */
function backup(path: string): void {
  try {
    renameSync(path, `${path}.bak`)
  } catch (e) {
    console.error('Не вдалося зберегти копію зіпсованої статистики', e)
  }
}

/** Читає `stats.json`: завеликий чи некоректний файл не довіряємо, а переносимо в `.bak` */
function read(path: string): GameRecord[] {
  if (!existsSync(path)) return []
  try {
    if (statSync(path).size > STATS_MAX_BYTES) throw new Error('завеликий файл')
    const list = parseStats(JSON.parse(readFileSync(path, 'utf8')))
    if (list) return list
  } catch {
    // нижче: файл зіпсований
  }
  backup(path)
  return []
}

/** Запис через тимчасовий файл; найстаріші записи відкидаються, доки файл не вкладеться в ліміт */
function write(path: string, records: GameRecord[]): void {
  let list = records
  let text = JSON.stringify({ v: 1, records: list })
  while (text.length > STATS_MAX_BYTES / 2 && list.length > 1) {
    list = list.slice(Math.ceil(list.length / 10))
    text = JSON.stringify({ v: 1, records: list })
  }
  try {
    writeFileSync(`${path}.tmp`, text, 'utf8')
    renameSync(`${path}.tmp`, path)
  } catch (e) {
    console.error('Не вдалося зберегти статистику', e)
  }
}

export function fileStatsStore(dir: string): StatsStore {
  const path = join(dir, FILE)
  return {
    list: () => read(path),
    add: (rec) => write(path, upsertRecord(read(path), rec, MAX_HOST_RECORDS)),
    clear: () => write(path, [])
  }
}

/** Для тестів і сесії без диска */
export function memoryStatsStore(): StatsStore {
  let list: GameRecord[] = []
  return { list: () => list, add: (rec) => void (list = upsertRecord(list, rec, MAX_HOST_RECORDS)), clear: () => void (list = []) }
}
