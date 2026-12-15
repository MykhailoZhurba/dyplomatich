/** Id власної карти: `c-` і 16 hex з SHA-256 канонічного JSON { map, view } (див. src/main/mapHash.ts) */
export const isCustomMapId = (x: unknown): x is string => typeof x === 'string' && /^c-[0-9a-f]{16}$/.test(x)

/** JSON зі сталим порядком ключів: однакові дані завжди дають однаковий рядок (а отже й однаковий хеш) */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortKeys(value))
}

function sortKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeys)
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {}
    for (const k of Object.keys(v).sort()) out[k] = sortKeys((v as Record<string, unknown>)[k])
    return out
  }
  return v
}
