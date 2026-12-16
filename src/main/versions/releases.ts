import { NOTES_MAX, compareVersions, isVersion } from '../../shared/versions'

/** Лише релізи цього репозиторію: інші адреси завантаження не приймаємо */
export const REPO = 'MykhailoZhurba/dyplomatich'
export const RELEASES_URL = `https://api.github.com/repos/${REPO}/releases?per_page=100`
/** Ліміт розміру одного файлу */
export const MAX_ASSET_BYTES = 400 * 1024 * 1024

export type Platform = 'win32' | 'darwin' | 'linux'
/** Що саме лежить у завантаженому файлі: від цього залежить розпакування й запуск */
export type FileKind = 'zip' | 'portable-exe' | 'dmg'

export interface AssetRef {
  name: string
  url: string
  size: number
  /** 64 hex-символи нижнього регістру */
  sha256: string
}

export interface Release {
  version: string
  date: string
  prerelease: boolean
  notes: string
  url: string
  /** Файл для теки версій; немає, якщо для цієї ОС нічого завантажити */
  file?: AssetRef & { kind: FileKind }
  /** Інсталятор NSIS (лише Windows): ним «Оновити» ставить нову версію поверх */
  installer?: AssetRef
}

export const assetNames = (v: string) => ({
  zip: `Diplomatych-${v}-win.zip`,
  portable: `Diplomatych-Portable-${v}.exe`,
  setup: `Diplomatych-Setup-${v}.exe`,
  dmg: `Diplomatych-${v}-mac.dmg`
})

export const downloadPrefix = (v: string): string => `https://github.com/${REPO}/releases/download/v${v}/`

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)

/** Файл релізу з точною назвою, правильною адресою, digest і розміром; інакше `undefined` */
function pickAsset(assets: unknown[], name: string, version: string): AssetRef | undefined {
  for (const a of assets) {
    if (!isObj(a) || a['name'] !== name) continue
    const url = a['browser_download_url']
    const digest = a['digest']
    const size = a['size']
    if (typeof url !== 'string' || url !== downloadPrefix(version) + name) continue
    const m = typeof digest === 'string' ? /^sha256:([0-9a-f]{64})$/.exec(digest) : null
    if (!m || !m[1]) continue
    if (typeof size !== 'number' || !Number.isInteger(size) || size < 1 || size > MAX_ASSET_BYTES) continue
    return { name, url, size, sha256: m[1] }
  }
  return undefined
}

function pickFiles(assets: unknown[], v: string, platform: Platform): Pick<Release, 'file' | 'installer'> {
  const n = assetNames(v)
  if (platform === 'darwin') {
    const dmg = pickAsset(assets, n.dmg, v)
    return dmg ? { file: { ...dmg, kind: 'dmg' } } : {}
  }
  if (platform !== 'win32') return {}
  const zip = pickAsset(assets, n.zip, v)
  const portable = zip ? undefined : pickAsset(assets, n.portable, v)
  const installer = pickAsset(assets, n.setup, v)
  const file = zip ? { ...zip, kind: 'zip' as const } : portable ? { ...portable, kind: 'portable-exe' as const } : undefined
  return { ...(file ? { file } : {}), ...(installer ? { installer } : {}) }
}

function parseDate(r: Record<string, unknown>): string {
  for (const key of ['published_at', 'created_at']) {
    const s = r[key]
    const t = typeof s === 'string' ? Date.parse(s) : NaN
    if (!Number.isNaN(t)) return new Date(t).toISOString()
  }
  return ''
}

function parseRelease(r: unknown, platform: Platform): Release | null {
  if (!isObj(r) || r['draft'] === true) return null
  const tag = r['tag_name']
  if (typeof tag !== 'string' || !/^v\d+\.\d+\.\d+$/.test(tag)) return null
  const version = tag.slice(1)
  if (!isVersion(version)) return null
  const body = typeof r['body'] === 'string' ? r['body'].trim().slice(0, NOTES_MAX) : ''
  const assets = Array.isArray(r['assets']) ? r['assets'] : []
  return {
    version,
    date: parseDate(r),
    prerelease: r['prerelease'] === true,
    notes: body,
    url: `https://github.com/${REPO}/releases/tag/${tag}`,
    ...pickFiles(assets, version, platform)
  }
}

/** Відповідь GitHub API (невідомий JSON) у список релізів, новіші першими. Усе сміття відкидається */
export function parseReleases(json: unknown, platform: Platform): Release[] {
  if (!Array.isArray(json)) return []
  const seen = new Set<string>()
  const out: Release[] = []
  for (const item of json) {
    const rel = parseRelease(item, platform)
    if (!rel || seen.has(rel.version)) continue
    seen.add(rel.version)
    out.push(rel)
  }
  return out.sort((a, b) => compareVersions(b.version, a.version))
}
