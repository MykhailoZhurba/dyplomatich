import { mkdtemp, readdir, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Run } from './exec'

const MAX_DEPTH = 2

/** Шукає файл чи теку з точною назвою не глибше двох рівнів; повертає шлях відносно `dir` */
export async function findEntry(dir: string, name: string, depth = 0): Promise<string | null> {
  let names: string[]
  try {
    names = await readdir(dir)
  } catch {
    return null
  }
  if (names.includes(name)) return name
  if (depth >= MAX_DEPTH) return null
  for (const n of names) {
    const sub = join(dir, n)
    if (!(await stat(sub).then((s) => s.isDirectory(), () => false))) continue
    const found = await findEntry(sub, name, depth + 1)
    if (found) return join(n, found)
  }
  return null
}

const fixed = (what: string, stderr: string) => new Error(`${what}${stderr.trim() ? `: ${stderr.trim().slice(0, 200)}` : ''}`)

/** Розпаковує zip вбудованим у Windows `tar.exe` (bsdtar вміє zip і не пише поза теку призначення) */
export async function extractZip(run: Run, zip: string, dir: string, systemRoot = 'C:\\Windows'): Promise<void> {
  const tar = join(systemRoot, 'System32', 'tar.exe')
  const r = await run(tar, ['-xf', zip, '-C', dir])
  if (r.code !== 0) throw fixed('Не вдалося розпакувати архів', r.stderr)
}

/** Монтує .dmg лише для читання, копіює `Diplomatych.app` у `dir`, завжди відмонтовує */
export async function extractDmg(run: Run, dmg: string, dir: string, appName = 'Diplomatych.app'): Promise<void> {
  const mount = await mkdtemp(join(tmpdir(), 'diplomatych-dmg-'))
  let attached = false
  try {
    const a = await run('hdiutil', ['attach', '-nobrowse', '-readonly', '-noautoopen', '-mountpoint', mount, dmg])
    if (a.code !== 0) throw fixed('Не вдалося відкрити .dmg', a.stderr)
    attached = true
    const app = await findEntry(mount, appName)
    if (!app) throw new Error(`У .dmg немає ${appName}`)
    const c = await run('ditto', [join(mount, app), join(dir, appName)])
    if (c.code !== 0) throw fixed('Не вдалося скопіювати програму', c.stderr)
  } finally {
    if (attached) {
      const d = await run('hdiutil', ['detach', mount])
      if (d.code !== 0) await run('hdiutil', ['detach', '-force', mount])
    }
    await rm(mount, { recursive: true, force: true }).catch(() => undefined)
  }
}
