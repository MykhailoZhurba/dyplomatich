import { mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { compareVersions, isVersion, type InstallKind, type Result } from '../../shared/versions'
import { downloadFile, type FetchLike } from './download'
import type { Detach } from './exec'
import { childEnv } from './launch'
import type { AssetRef, Release } from './releases'

export interface UpdateDeps {
  kind: InstallKind
  current: string
  env: NodeJS.ProcessEnv
  fetch: FetchLike
  getRelease: (version: string) => Promise<Release | undefined>
  /** Завантаження теки версій (portable) */
  install: (rel: Release) => Promise<Result>
  /** Запускає `fn(signal)` як завантаження цієї версії: прогрес, скасування, один раз за раз */
  track: (version: string, fn: (signal: AbortSignal, progress: (received: number, total: number) => void) => Promise<Result>) => Promise<Result>
  tmpDir: string
  downloadsDir: string
  detach: Detach
  /** Закриває програму одразу */
  quit: () => void
  openPath: (p: string) => Promise<string>
}

/** Перевірений файл у `dir`; стару копію з такою ж назвою замінює */
async function fetchTo(d: UpdateDeps, version: string, asset: AssetRef, dir: string): Promise<Result & { path?: string }> {
  const dest = join(dir, asset.name)
  const r = await d.track(version, async (signal, progress) => {
    await mkdir(dir, { recursive: true })
    await rm(dest, { force: true })
    const res = await downloadFile({ fetch: d.fetch, asset, dest, signal, onProgress: progress })
    return res.ok ? { ok: true } : { ok: false, error: res.error }
  })
  return r.ok ? { ok: true, path: dest } : r
}

async function updateNsis(d: UpdateDeps, rel: Release): Promise<Result> {
  if (!rel.installer) return { ok: false, error: 'Для цієї версії немає інсталятора' }
  const r = await fetchTo(d, rel.version, rel.installer, join(d.tmpDir, 'diplomatych-update'))
  if (!r.ok || !r.path) return r.ok ? { ok: false, error: 'Не вдалося завантажити інсталятор' } : r
  // Ті самі прапорці, що й в electron-updater: тихо, поверх попередньої версії, з перезапуском
  d.detach(r.path, ['--updated', '/S', '--force-run'], childEnv(d.env))
  d.quit()
  return { ok: true }
}

async function updateMac(d: UpdateDeps, rel: Release): Promise<Result> {
  if (!rel.file) return { ok: false, error: 'Для цієї версії немає .dmg' }
  const r = await fetchTo(d, rel.version, rel.file, d.downloadsDir)
  if (!r.ok || !r.path) return r.ok ? { ok: false, error: 'Не вдалося завантажити .dmg' } : r
  const err = await d.openPath(r.path)
  return err ? { ok: false, error: `Не вдалося відкрити .dmg: ${err}` } : { ok: true }
}

/** «Оновити»: лише на стабільну версію, новішу за поточну, яка є в списку релізів */
export async function updateTo(d: UpdateDeps, version: string): Promise<Result> {
  if (!isVersion(version)) return { ok: false, error: 'Некоректна версія' }
  if (d.kind === 'dev') return { ok: false, error: 'Оновлення працює лише у зібраній грі' }
  if (compareVersions(version, d.current) <= 0) return { ok: false, error: 'Ця версія не новіша за поточну' }
  const rel = await d.getRelease(version)
  if (!rel) return { ok: false, error: 'Такої версії немає в списку релізів' }
  if (rel.prerelease) return { ok: false, error: 'Тестові версії не встановлюються кнопкою «Оновити»' }
  if (d.kind === 'nsis') return updateNsis(d, rel)
  if (d.kind === 'mac') return updateMac(d, rel)
  return d.install(rel)
}
