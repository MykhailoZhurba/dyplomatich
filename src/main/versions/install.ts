import { mkdir, rename, rm } from 'node:fs/promises'
import { join } from 'node:path'
import type { Result } from '../../shared/versions'
import { downloadFile, type FetchLike } from './download'
import type { Run } from './exec'
import { extractDmg, extractZip, findEntry } from './extract'
import type { Release } from './releases'
import { dlPath, partPaths, versionDir, writeReady, type ReadyMarker } from './store'

export interface InstallDeps {
  fetch: FetchLike
  run: Run
  root: string
  systemRoot?: string
}

const ENTRY_EXE = 'Diplomatych.exe'
const ENTRY_APP = 'Diplomatych.app'

/** Розкладає перевірений файл у теку версії й повертає позначку готовності */
async function unpack(d: InstallDeps, rel: Release, dl: string, dir: string): Promise<ReadyMarker> {
  const file = rel.file
  if (!file) throw new Error('Немає файлу')
  if (file.kind === 'portable-exe') {
    await rename(dl, join(dir, file.name))
    return { kind: file.kind, entry: file.name }
  }
  const entry = file.kind === 'zip' ? ENTRY_EXE : ENTRY_APP
  if (file.kind === 'zip') await extractZip(d.run, dl, dir, d.systemRoot)
  else await extractDmg(d.run, dl, dir, ENTRY_APP)
  const found = await findEntry(dir, entry)
  if (!found) throw new Error(`В архіві немає ${entry}`)
  return { kind: file.kind, entry: found }
}

/** Завантаження версії в теку версій: файл → перевірка SHA-256 → розпакування → `ready.json` останнім */
export async function installRelease(d: InstallDeps, rel: Release, signal: AbortSignal, onProgress?: (received: number, total: number) => void): Promise<Result> {
  const file = rel.file
  if (!file) return { ok: false, error: 'Для цієї системи немає файлу цієї версії' }
  const dir = versionDir(d.root, rel.version)
  const dl = dlPath(dir)
  const cleanup = async () => {
    for (const p of [dir, ...partPaths(dir)]) await rm(p, { recursive: true, force: true }).catch(() => undefined)
  }
  try {
    await cleanup()
    await mkdir(dir, { recursive: true })
    const r = await downloadFile({ fetch: d.fetch, asset: file, dest: dl, signal, onProgress })
    if (!r.ok) {
      await cleanup()
      return { ok: false, error: r.error }
    }
    const marker = await unpack(d, rel, dl, dir)
    await rm(dl, { force: true })
    await writeReady(dir, marker)
    return { ok: true }
  } catch (e) {
    await cleanup()
    return { ok: false, error: e instanceof Error && e.message ? e.message : 'Не вдалося встановити версію' }
  }
}
