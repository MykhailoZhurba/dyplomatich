import { compareVersions, isVersion, type DownloadProgress, type VersionInfo } from '../shared/versions'

const DISMISSED_KEY = 'update-dismissed'
const PRERELEASE_KEY = 'versions-prerelease'
const MB = 1024 * 1024

/** Найновіша стабільна версія з файлом для цієї ОС, якщо вона новіша за поточну й не відкладена кнопкою «Пізніше» */
export function pendingUpdate(versions: readonly VersionInfo[], current: string, dismissed: string | null): VersionInfo | undefined {
  const newer = versions.filter((v) => !v.prerelease && v.available && compareVersions(v.version, current) > 0)
  const best = newer.reduce<VersionInfo | undefined>((a, v) => (!a || compareVersions(v.version, a.version) > 0 ? v : a), undefined)
  if (best && dismissed && isVersion(dismissed) && compareVersions(best.version, dismissed) <= 0) return undefined
  return best
}

/** Рядки екрана: новіші першими; тестові приховані, якщо не ввімкнено показ (поточну й завантажену лишаємо завжди) */
export function visibleVersions(versions: readonly VersionInfo[], showPrerelease: boolean): VersionInfo[] {
  return versions
    .filter((v) => showPrerelease || !v.prerelease || v.current || v.downloaded)
    .sort((a, b) => compareVersions(b.version, a.version))
}

/** Розмір у мегабайтах з округленням угору, щоб «0 МБ» не траплялось */
export const sizeMb = (bytes: number): number => Math.max(1, Math.round(bytes / MB))

/** Відсоток завантаження 0–100; без відомого розміру 0 */
export function percent(p: DownloadProgress | undefined): number {
  if (!p || p.total <= 0) return 0
  return Math.min(100, Math.max(0, Math.floor((p.received / p.total) * 100)))
}

/** Дата релізу в мові інтерфейсу; зіпсована дата дає порожній рядок */
export function formatDate(iso: string, lang: 'uk' | 'en'): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString(lang === 'en' ? 'en-GB' : 'uk-UA', { day: 'numeric', month: 'long', year: 'numeric' })
}

/** Копія списку з іншим станом завантаження однієї версії (після завантаження чи видалення, без нового запиту до GitHub) */
export function markDownloaded(versions: readonly VersionInfo[], version: string, downloaded: boolean): VersionInfo[] {
  return versions.map((v) => (v.version === version ? { ...v, downloaded } : v))
}

/** Копія запису без одного ключа */
export function without<T>(rec: Readonly<Record<string, T>>, key: string): Record<string, T> {
  return Object.fromEntries(Object.entries(rec).filter(([k]) => k !== key))
}

export function readDismissed(): string | null {
  try {
    return localStorage.getItem(DISMISSED_KEY)
  } catch {
    return null
  }
}

export function writeDismissed(version: string): void {
  try {
    localStorage.setItem(DISMISSED_KEY, version)
  } catch {
    // сховище недоступне: банер повернеться після перезапуску
  }
}

export function readShowPrerelease(): boolean {
  try {
    return localStorage.getItem(PRERELEASE_KEY) === '1'
  } catch {
    return false
  }
}

export function writeShowPrerelease(on: boolean): void {
  try {
    localStorage.setItem(PRERELEASE_KEY, on ? '1' : '0')
  } catch {
    // сховище недоступне: вибір діє до закриття
  }
}
