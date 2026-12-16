import { describe, expect, it } from 'vitest'
import { detectInstallKind, type InstallEnv } from './installKind'

const base: InstallEnv = { isPackaged: true, platform: 'win32', env: {}, execPath: 'C:\\Users\\a\\AppData\\Local\\Programs\\Diplomatych\\Diplomatych.exe', versionsRoot: 'C:\\Users\\a\\AppData\\Local\\Diplomatych\\versions' }

describe('як запущено цю копію', () => {
  it('не зібрана гра це dev на будь-якій ОС', () => {
    expect(detectInstallKind({ ...base, isPackaged: false })).toBe('dev')
    expect(detectInstallKind({ ...base, isPackaged: false, platform: 'darwin' })).toBe('dev')
  })
  it('macOS це mac, Linux у зібраному вигляді теж dev', () => {
    expect(detectInstallKind({ ...base, platform: 'darwin' })).toBe('mac')
    expect(detectInstallKind({ ...base, platform: 'linux' })).toBe('dev')
  })
  it('Windows: portable за змінною лаунчера, інакше nsis', () => {
    expect(detectInstallKind({ ...base, env: { PORTABLE_EXECUTABLE_FILE: 'C:\\x\\p.exe' } })).toBe('portable')
    expect(detectInstallKind(base)).toBe('nsis')
  })
  it('Windows: копія з теки версій (розпакований zip) теж portable', () => {
    expect(detectInstallKind({ ...base, execPath: 'C:\\Users\\a\\AppData\\Local\\Diplomatych\\versions\\0.4.0\\Diplomatych.exe' })).toBe('portable')
  })
})
