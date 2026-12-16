/**
 * Вибір версії й оновлення з релізів GitHub: спільний контракт main ↔ preload ↔ renderer.
 * Логіка в src/main/versions/, екран у renderer. Номер версії завжди `X.Y.Z` (`isVersion`).
 */

/** Як запущено цю копію гри: від цього залежить, що робить «Оновити» */
export type InstallKind = 'nsis' | 'portable' | 'mac' | 'dev'

export interface VersionInfo {
  /** `X.Y.Z` без `v` */
  version: string
  /** ISO-дата публікації релізу */
  date: string
  /** Тестова версія (pre-release на GitHub) */
  prerelease: boolean
  /** Текст релізу (markdown як є), обрізаний до `NOTES_MAX` */
  notes: string
  /** Сторінка релізу на GitHub */
  url: string
  /** Це версія, яка зараз запущена */
  current: boolean
  /** Уже завантажена в теку версій і готова до запуску */
  downloaded: boolean
  /** Для цієї ОС є файл, який можна завантажити */
  available: boolean
  /** Розмір завантаження в байтах, якщо є файл */
  size?: number
}

export type Result = { ok: true } | { ok: false; error: string }

export type VersionsList =
  | { ok: true; versions: VersionInfo[]; checkedAt: number; offline?: boolean }
  | { ok: false; error: string }

export interface AppVersionInfo {
  current: string
  kind: InstallKind
  platform: 'win32' | 'darwin' | 'linux'
}

export interface DownloadProgress {
  version: string
  received: number
  total: number
}

/** `window.versions` (preload). У браузері (npm run dev без Electron) його немає */
export interface VersionsApi {
  info(): Promise<AppVersionInfo>
  /** Список релізів (новіші першими) разом із завантаженими; `force` оминає кеш у 10 хв */
  list(force?: boolean): Promise<VersionsList>
  download(version: string): Promise<Result>
  cancel(version: string): void
  /** Запускає завантажену версію й закриває цю */
  launch(version: string): Promise<Result>
  remove(version: string): Promise<Result>
  /** «Оновити» до найновішої стабільної: nsis ставить і перезапускає, portable завантажує, mac відкриває .dmg */
  update(version: string): Promise<Result>
  onProgress(cb: (p: DownloadProgress) => void): () => void
}

export const NOTES_MAX = 4000

export function isVersion(x: unknown): x is string {
  return typeof x === 'string' && /^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(x)
}

/** Порівняння `X.Y.Z`: від’ємне, якщо a старша */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map(Number)
  const pb = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (d !== 0) return d
  }
  return 0
}

declare global {
  interface Window {
    versions?: VersionsApi
  }
}
