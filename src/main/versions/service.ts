import type { AppVersionInfo, DownloadProgress, InstallKind, Result, VersionInfo, VersionsList } from '../../shared/versions'
import { compareVersions, isVersion, NOTES_MAX } from '../../shared/versions'
import type { ReleasesOutcome } from './cache'
import type { FetchLike } from './download'
import type { Detach, Run } from './exec'
import { installRelease } from './install'
import { launchVersion } from './launch'
import { REPO, type Platform, type Release } from './releases'
import { listDownloaded, removeVersionFiles } from './store'
import { updateTo } from './update'

export interface ServiceDeps {
  current: string
  kind: InstallKind
  platform: Platform
  root: string
  env: NodeJS.ProcessEnv
  systemRoot?: string
  tmpDir: string
  downloadsDir: string
  fetch: FetchLike
  run: Run
  detach: Detach
  getReleases: (force?: boolean) => Promise<ReleasesOutcome>
  emitProgress: (p: DownloadProgress) => void
  /** Закриває програму й після виходу викликає `fn` */
  quitThen: (fn: () => void) => void
  quit: () => void
  openPath: (p: string) => Promise<string>
}

const bad = (): Result => ({ ok: false, error: 'Некоректна версія' })

/** Уся логіка вибору версій без Electron: усе зовнішнє приходить через `ServiceDeps` */
export function createVersionsService(d: ServiceDeps) {
  const active = new Map<string, AbortController>()

  async function track(version: string, fn: (s: AbortSignal, progress: (r: number, t: number) => void) => Promise<Result>): Promise<Result> {
    if (active.has(version)) return { ok: false, error: 'Ця версія вже завантажується' }
    const ctl = new AbortController()
    active.set(version, ctl)
    try {
      return await fn(ctl.signal, (received, total) => d.emitProgress({ version, received, total }))
    } finally {
      active.delete(version)
    }
  }

  const install = (rel: Release): Promise<Result> =>
    track(rel.version, (signal, progress) => installRelease({ fetch: d.fetch, run: d.run, root: d.root, systemRoot: d.systemRoot }, rel, signal, progress))

  const findRelease = async (version: string): Promise<Release | undefined> => {
    const r = await d.getReleases(false)
    return r.ok ? r.releases.find((x) => x.version === version) : undefined
  }

  const toInfo = (r: Release, downloaded: Set<string>): VersionInfo => ({
    version: r.version,
    date: r.date,
    prerelease: r.prerelease,
    notes: r.notes.slice(0, NOTES_MAX),
    url: r.url,
    current: r.version === d.current,
    downloaded: downloaded.has(r.version),
    available: !!r.file,
    ...(r.file ? { size: r.file.size } : {})
  })

  /** Завантажена версія, якої вже немає в списку (офлайн чи реліз знято) */
  const localOnly = (version: string): VersionInfo => ({
    version,
    date: '',
    prerelease: false,
    notes: '',
    url: `https://github.com/${REPO}/releases/tag/v${version}`,
    current: version === d.current,
    downloaded: true,
    available: false
  })

  return {
    info: (): AppVersionInfo => ({ current: d.current, kind: d.kind, platform: d.platform }),

    async list(force = false): Promise<VersionsList> {
      const [out, downloaded] = await Promise.all([d.getReleases(force), listDownloaded(d.root, new Set(active.keys()))])
      if (!out.ok && downloaded.size === 0) return { ok: false, error: out.error }
      const releases = out.ok ? out.releases : []
      const known = new Set(releases.map((r) => r.version))
      const extra = [...downloaded].filter((v) => !known.has(v)).map(localOnly)
      const versions = [...releases.map((r) => toInfo(r, downloaded)), ...extra].sort((a, b) => compareVersions(b.version, a.version))
      return { ok: true, versions, checkedAt: out.ok ? out.checkedAt : 0, ...(!out.ok || out.offline ? { offline: true } : {}) }
    },

    async download(version: string): Promise<Result> {
      if (!isVersion(version)) return bad()
      if (version === d.current) return { ok: false, error: 'Це поточна версія' }
      const rel = await findRelease(version)
      if (!rel) return { ok: false, error: 'Такої версії немає в списку релізів' }
      return install(rel)
    },

    cancel(version: string): void {
      if (isVersion(version)) active.get(version)?.abort()
    },

    launch: (version: string): Promise<Result> => launchVersion({ platform: d.platform, root: d.root, current: d.current, env: d.env, detach: d.detach, quitThen: d.quitThen }, version),

    async remove(version: string): Promise<Result> {
      if (!isVersion(version)) return bad()
      if (version === d.current) return { ok: false, error: 'Поточну версію видалити не можна' }
      if (active.has(version)) return { ok: false, error: 'Версія завантажується: спершу скасуйте завантаження' }
      try {
        await removeVersionFiles(d.root, version)
        return { ok: true }
      } catch {
        return { ok: false, error: 'Не вдалося видалити: можливо, ця версія зараз запущена' }
      }
    },

    update: (version: string): Promise<Result> =>
      updateTo(
        {
          kind: d.kind,
          current: d.current,
          env: d.env,
          fetch: d.fetch,
          getRelease: findRelease,
          install,
          track,
          tmpDir: d.tmpDir,
          downloadsDir: d.downloadsDir,
          detach: d.detach,
          quit: d.quit,
          openPath: d.openPath
        },
        version
      )
  }
}

export type VersionsService = ReturnType<typeof createVersionsService>
