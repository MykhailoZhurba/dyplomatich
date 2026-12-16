import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { isAbsolute, join, resolve, sep } from 'node:path'
import { isVersion } from '../../shared/versions'
import type { FileKind, Platform } from './releases'

/** Позначка «версія завантажена повністю»: пишеться останньою, без неї тека вважається сміттям */
export const READY_FILE = 'ready.json'
const KINDS: readonly string[] = ['zip', 'portable-exe', 'dmg']

export interface ReadyMarker {
  kind: FileKind
  /** Шлях до exe чи .app усередині теки версії, відносний */
  entry: string
}

/** Windows: `%LOCALAPPDATA%\Diplomatych\versions` (по ~110–220 МБ на версію, не в роумінг-профіль), інакше userData/versions */
export function versionsRoot(o: { platform: Platform; localAppData?: string; userData: string }): string {
  if (o.platform === 'win32' && o.localAppData) return join(o.localAppData, 'Diplomatych', 'versions')
  return join(o.userData, 'versions')
}

/** Теку версії будуємо лише з перевіреного `X.Y.Z`: вийти за межі кореня неможливо */
export function versionDir(root: string, version: string): string {
  if (!isVersion(version)) throw new Error('Некоректний номер версії')
  return join(root, version)
}

/** Шлях `p` лежить строго всередині `root` (після нормалізації) */
export function isInside(root: string, p: string): boolean {
  const r = resolve(root)
  const t = resolve(p)
  return t !== r && t.startsWith(r.endsWith(sep) ? r : r + sep)
}

/** Тимчасові файли завантаження поруч із текою версії */
export const dlPath = (dir: string): string => `${dir}.dl`
export const partPaths = (dir: string): string[] => [dlPath(dir), `${dlPath(dir)}.part`]

export async function writeReady(dir: string, m: ReadyMarker): Promise<void> {
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, READY_FILE), JSON.stringify(m), 'utf8')
}

/** Позначка й файл запуску, якщо версія завантажена повністю; `entryPath` гарантовано всередині `dir` */
export async function readReady(dir: string): Promise<{ kind: FileKind; entryPath: string } | null> {
  try {
    const raw: unknown = JSON.parse(await readFile(join(dir, READY_FILE), 'utf8'))
    if (typeof raw !== 'object' || raw === null) return null
    const { kind, entry } = raw as Record<string, unknown>
    if (typeof kind !== 'string' || !KINDS.includes(kind)) return null
    if (typeof entry !== 'string' || entry === '' || entry.includes('\0') || isAbsolute(entry)) return null
    const entryPath = resolve(dir, entry)
    if (!isInside(dir, entryPath)) return null
    await stat(entryPath)
    return { kind: kind as FileKind, entryPath }
  } catch {
    return null
  }
}

/** Завантажені версії; `busy` (завантаження в процесі) не чіпаємо. Недокачане сміття прибирається */
export async function listDownloaded(root: string, busy: ReadonlySet<string> = new Set()): Promise<Set<string>> {
  const done = new Set<string>()
  let names: string[]
  try {
    names = await readdir(root)
  } catch {
    return done
  }
  for (const name of names) {
    const v = name.replace(/\.dl(\.part)?$/, '')
    if (!isVersion(v) || busy.has(v)) continue
    if (v === name && (await readReady(join(root, name)))) done.add(name)
    else await rm(join(root, name), { recursive: true, force: true }).catch(() => undefined)
  }
  return done
}

export async function removeVersionFiles(root: string, version: string): Promise<void> {
  const dir = versionDir(root, version)
  for (const p of [dir, ...partPaths(dir)]) {
    if (!isInside(root, p)) throw new Error('Шлях поза текою версій')
    await rm(p, { recursive: true, force: true })
  }
}
