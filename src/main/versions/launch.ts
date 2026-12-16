import { dirname } from 'node:path'
import { isVersion, type Result } from '../../shared/versions'
import type { Detach } from './exec'
import type { Platform } from './releases'
import { readReady, versionDir } from './store'

export interface LaunchDeps {
  platform: Platform
  root: string
  current: string
  env: NodeJS.ProcessEnv
  detach: Detach
  /** Закриває цю програму й після виходу викликає `fn` (щоб дві копії не ділили теку даних) */
  quitThen: (fn: () => void) => void
}

/** Середовище для запуску іншої версії: без слідів portable-запуску цієї (інакше нова вважала б себе portable) */
export function childEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const out: NodeJS.ProcessEnv = {}
  for (const [k, v] of Object.entries(env)) {
    if (k.startsWith('PORTABLE_EXECUTABLE_') || k === 'ELECTRON_RUN_AS_NODE') continue
    out[k] = v
  }
  return out
}

export async function launchVersion(d: LaunchDeps, version: string): Promise<Result> {
  if (!isVersion(version)) return { ok: false, error: 'Некоректна версія' }
  if (version === d.current) return { ok: false, error: 'Ця версія вже запущена' }
  if (d.platform !== 'win32' && d.platform !== 'darwin') return { ok: false, error: 'Запуск версій працює лише у Windows і macOS' }
  const ready = await readReady(versionDir(d.root, version))
  if (!ready) return { ok: false, error: 'Версію не завантажено' }
  const env = childEnv(d.env)
  const start = () =>
    d.platform === 'win32' ? d.detach(ready.entryPath, [], env, dirname(ready.entryPath)) : d.detach('open', ['-n', '-a', ready.entryPath], env)
  d.quitThen(start)
  return { ok: true }
}
