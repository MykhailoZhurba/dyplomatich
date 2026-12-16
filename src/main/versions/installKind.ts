import type { InstallKind } from '../../shared/versions'

export interface InstallEnv {
  isPackaged: boolean
  platform: NodeJS.Platform
  env: Record<string, string | undefined>
  /** Шлях до виконуваного файлу цієї копії (`process.execPath`) */
  execPath: string
  /** Коренева тека завантажених версій */
  versionsRoot: string
}

/** Як запущено цю копію: від цього залежить, що робить «Оновити» */
export function detectInstallKind(e: InstallEnv): InstallKind {
  if (!e.isPackaged) return 'dev'
  if (e.platform === 'darwin') return 'mac'
  if (e.platform !== 'win32') return 'dev'
  if (e.env['PORTABLE_EXECUTABLE_FILE']) return 'portable'
  // Версія з теки версій (розпакований zip) не встановлена, тож оновлюється як portable
  const norm = (p: string) => p.replace(/\//g, '\\').toLowerCase()
  if (norm(e.execPath).startsWith(norm(e.versionsRoot) + '\\')) return 'portable'
  return 'nsis'
}
