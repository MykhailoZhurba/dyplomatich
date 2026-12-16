import { createHash } from 'node:crypto'
import { assetNames, downloadPrefix } from './releases'

/** Лише для тестів: відповідь GitHub API у справжній формі (`digest` у вигляді `sha256:...`) */
export const sha256 = (data: Uint8Array | string): string => createHash('sha256').update(data).digest('hex')

export interface FakeAsset {
  name: string
  size?: number
  digest?: string
  url?: string
}

export function rawAsset(version: string, a: FakeAsset): Record<string, unknown> {
  return {
    name: a.name,
    size: a.size ?? 150_000_000,
    digest: a.digest ?? `sha256:${'a'.repeat(64)}`,
    browser_download_url: a.url ?? downloadPrefix(version) + a.name,
    content_type: 'application/octet-stream',
    state: 'uploaded'
  }
}

export interface FakeRelease {
  draft?: boolean
  prerelease?: boolean
  body?: string | null
  tag?: string
  assets?: FakeAsset[]
}

export function rawRelease(version: string, o: FakeRelease = {}): Record<string, unknown> {
  const n = assetNames(version)
  const assets = o.assets ?? [{ name: n.setup }, { name: n.portable }, { name: n.zip }, { name: n.dmg }]
  return {
    tag_name: o.tag ?? `v${version}`,
    name: `Diplomatych v${version}`,
    draft: o.draft ?? false,
    prerelease: o.prerelease ?? false,
    published_at: '2026-12-10T10:00:00Z',
    created_at: '2026-12-10T09:00:00Z',
    body: o.body === undefined ? `Що нового у ${version}` : o.body,
    assets: assets.map((a) => rawAsset(version, a))
  }
}
