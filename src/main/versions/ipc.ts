import { app, ipcMain, net, shell, type BrowserWindow } from 'electron'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { isVersion } from '../../shared/versions'
import { createReleasesSource } from './cache'
import type { FetchLike } from './download'
import { detach, run } from './exec'
import { detectInstallKind } from './installKind'
import type { Platform } from './releases'
import { createVersionsService } from './service'
import { versionsRoot } from './store'

const BAD = { ok: false, error: 'Некоректна версія' } as const

/** IPC `versions:*`: аргументи від renderer перевіряються тут, уся логіка в `service.ts` */
export function registerVersions(win: BrowserWindow): void {
  const platform = process.platform as Platform
  const root = versionsRoot({ platform, localAppData: process.env['LOCALAPPDATA'], userData: app.getPath('userData') })
  const fetch = ((url, init) => net.fetch(url, init)) as FetchLike
  const service = createVersionsService({
    current: app.getVersion(),
    kind: detectInstallKind({ isPackaged: app.isPackaged, platform: process.platform, env: process.env, execPath: process.execPath, versionsRoot: root }),
    platform,
    root,
    env: process.env,
    systemRoot: process.env['SystemRoot'],
    tmpDir: tmpdir(),
    downloadsDir: app.getPath('downloads'),
    fetch,
    run,
    detach,
    getReleases: createReleasesSource({ fetch, platform, file: join(app.getPath('userData'), 'versions-cache.json') }),
    emitProgress: (p) => {
      if (!win.isDestroyed()) win.webContents.send('versions:progress', p)
    },
    // 'quit' настає вже після закриття вікон: нова копія не бореться за теку даних з цією
    quitThen: (fn) => {
      app.once('quit', fn)
      app.quit()
    },
    quit: () => app.quit(),
    openPath: (p) => shell.openPath(p)
  })
  ipcMain.handle('versions:info', () => service.info())
  ipcMain.handle('versions:list', (_e, force: unknown) => service.list(force === true))
  ipcMain.handle('versions:download', (_e, v: unknown) => (isVersion(v) ? service.download(v) : BAD))
  ipcMain.on('versions:cancel', (_e, v: unknown) => {
    if (isVersion(v)) service.cancel(v)
  })
  ipcMain.handle('versions:launch', (_e, v: unknown) => (isVersion(v) ? service.launch(v) : BAD))
  ipcMain.handle('versions:remove', (_e, v: unknown) => (isVersion(v) ? service.remove(v) : BAD))
  ipcMain.handle('versions:update', (_e, v: unknown) => (isVersion(v) ? service.update(v) : BAD))
}
