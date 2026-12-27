import { isRole } from '../shared/roles'
import { app, BrowserWindow, ipcMain } from 'electron'
import { join } from 'node:path'
import { isSaveId, NetSession, SAVE_MAX_BYTES } from './session'
import { fileStore } from './saveStore'
import { registerMapFiles } from './mapFiles'
import { fileLibrary, type MapLibrary } from './mapLibrary'
import { fileMapCache } from './mapSync'
import { registerMapLibrary } from './mapLibraryIpc'
import { registerReportFile } from './reportFile'
import { fileStatsStore, type StatsStore } from './statsStore'
import { registerStats } from './statsIpc'
import { openTextFile, saveTextFile } from './files'
import { BOT_LEVELS, type BotLevel } from '../bot'
import { isCustomMapId } from '../shared/customMap'
import { registerVersions } from './versions/ipc'
import { isMapId } from '../shared/maps'
import type { Phase } from '../core'
import { parseVerdict } from '../shared/press'
import { isRelayUrl, parseAdminEdit, parseClientMsg } from '../shared/protocol'

let session: NetSession | null = null

/** IPC: аргументи від renderer не довіряємо, форму перевіряє той самий парсер, що й на хості */
function registerIpc(win: BrowserWindow, library: MapLibrary, stats: StatsStore): void {
  const emit = (channel: string, payload: unknown) => {
    if (!win.isDestroyed()) win.webContents.send(channel, payload)
  }
  session = new NetSession(emit, undefined, undefined, undefined, fileStore(app.getPath('userData')), { library, cache: fileMapCache(join(app.getPath('userData'), 'map-cache')) }, (rec) => stats.add(rec))
  const s = session
  const str = (x: unknown, max = 64): string | null => (typeof x === 'string' && x.length > 0 && x.length <= max ? x : null)
  ipcMain.handle('net:host', (_e, o: { name?: unknown; password?: unknown; port?: unknown; mapId?: unknown; relay?: unknown; lang?: unknown; label?: unknown; led?: unknown }) => {
    const name = str(o?.name, 32)
    const port = typeof o?.port === 'number' && Number.isInteger(o.port) && o.port > 1023 && o.port < 65536 ? o.port : undefined
    if (!name) return { ok: false, error: 'Вкажіть ім’я' }
    const relay = isRelayUrl(o?.relay) ? o.relay : undefined
    if (o?.relay && !relay) return { ok: false, error: 'Адреса реле має виглядати як wss://назва.workers.dev' }
    return s.hostGame({ name, password: str(o?.password, 64) ?? undefined, port, relay, mapId: isMapId(o?.mapId) || isCustomMapId(o?.mapId) ? o.mapId : undefined, lang: o?.lang === 'en' ? 'en' : 'uk', label: typeof o?.label === 'string' ? o.label : undefined, led: o?.led === true })
  })
  ipcMain.handle('net:join', (_e, o: { invite?: unknown; name?: unknown; spectate?: unknown }) => {
    const invite = str(o?.invite, 600)
    const name = str(o?.name, 32)
    if (!invite || !name) return { ok: false, error: 'Вкажіть ім’я та код запрошення' }
    return s.join({ invite, name, spectate: o?.spectate === true })
  })
  const noSave = { ok: false, error: 'Збереження не знайдено' } as const
  ipcMain.handle('net:savedGames', () => s.savedGames())
  ipcMain.handle('net:resume', (_e, o: { name?: unknown; id?: unknown }) => {
    const name = str(o?.name, 32)
    if (!name) return { ok: false, error: 'Вкажіть ім’я' }
    return isSaveId(o?.id) ? s.resumeGame({ name, id: o.id }) : noSave
  })
  ipcMain.handle('net:deleteSave', (_e, id: unknown) => (isSaveId(id) ? s.deleteSave(id) : noSave))
  ipcMain.handle('net:renameSave', (_e, id: unknown, label: unknown) => (isSaveId(id) ? s.renameSave(id, label) : noSave))
  ipcMain.handle('net:exportSave', async (_e, id: unknown) => {
    const text = isSaveId(id) ? s.exportSave(id) : null
    if (!text) return noSave
    const name = (s.savedGames().find((g) => g.id === id)?.label ?? 'diplomatych-save').replace(/[^\p{L}\p{N}_-]+/gu, '-').slice(0, 40)
    return saveTextFile(win, text, `${name}.json`, 'Збереження Diplomatych (JSON)')
  })
  ipcMain.handle('net:importSave', async () => {
    const r = await openTextFile(win, 'Збереження Diplomatych (JSON)', SAVE_MAX_BYTES)
    if (!r.ok || r.text === undefined) return r
    return s.importSave(r.text)
  })
  ipcMain.on('net:claim', (_e, power: unknown, role: unknown) => {
    const m = parseClientMsg({ t: 'claim', power, role })
    if (m?.t === 'claim') s.claim(m.power, m.role)
  })
  ipcMain.handle('net:setSeat', (_e, player: unknown, power: unknown, role: unknown) => {
    if (typeof player !== 'string' || !(power === null || typeof power === 'string') || !(role === undefined || isRole(role))) return { ok: false, error: 'Некоректне повідомлення' }
    return s.setSeat(player, power, role)
  })
  ipcMain.on('net:draw', (_e, vote: unknown) => {
    const m = parseClientMsg({ t: 'draw', vote })
    if (m?.t === 'draw') s.draw(m.vote)
  })
  ipcMain.on('net:start', (_e, setup: unknown) => s.start(setup))
  ipcMain.on('net:force', (_e, at?: { turn?: unknown; phase?: unknown }) => s.force(at ? { turn: Number(at.turn), phase: at.phase as Phase } : undefined))
  ipcMain.handle('net:setDeadline', (_e, o: { at?: unknown; auto?: unknown; repeat?: unknown }) => {
    const at = o?.at === null ? null : typeof o?.at === 'number' && Number.isFinite(o.at) ? o.at : undefined
    if (at === undefined) return { ok: false, error: 'Некоректний дедлайн' }
    return s.setDeadline(at, o.auto === true, o.repeat === true)
  })
  // Мигання значка в панелі завдань: лише коли вікно не у фокусі, з фокусом воно гасне само
  ipcMain.on('app:attention', (_e, on: unknown) => {
    if (typeof on !== 'boolean' || win.isDestroyed()) return
    win.flashFrame(on && !win.isFocused())
  })
  win.on('focus', () => win.flashFrame(false))
  ipcMain.on('app:fullscreen', (_e, on: unknown) => {
    if (typeof on === 'boolean' && !win.isDestroyed()) win.setFullScreen(on)
  })
  // F11 і кнопка вікна теж міняють режим: перемикач у налаштуваннях має це показати
  win.on('enter-full-screen', () => emit('app:fullscreen', true))
  win.on('leave-full-screen', () => emit('app:fullscreen', false))
  ipcMain.on('net:addBot', (_e, power: unknown, level: unknown) => {
    if (typeof power === 'string' && power.length <= 64 && BOT_LEVELS.includes(level as BotLevel)) s.addBot(power, level as BotLevel)
  })
  ipcMain.on('net:removeBot', (_e, power: unknown) => {
    if (typeof power === 'string' && power.length <= 64) s.removeBot(power)
  })
  ipcMain.on('net:orders', (_e, orders: unknown, betray: unknown) => {
    const m = parseClientMsg({ t: 'orders', orders, betray })
    if (m?.t === 'orders') s.orders(m.orders, m.betray ?? [])
  })
  ipcMain.on('net:retreats', (_e, choices: unknown) => {
    const m = parseClientMsg({ t: 'retreats', choices })
    if (m?.t === 'retreats') s.retreats(m.choices)
  })
  ipcMain.on('net:form', (_e, builds: unknown, disbands: unknown) => {
    const m = parseClientMsg({ t: 'form', builds, disbands })
    if (m?.t === 'form') s.form(m.builds, m.disbands)
  })
  ipcMain.on('net:setName', (_e, name: unknown) => {
    const m = parseClientMsg({ t: 'setName', name })
    if (m?.t === 'setName') s.setName(m.name)
  })
  ipcMain.on('net:rename', (_e, unit: unknown, name: unknown) => {
    const m = parseClientMsg({ t: 'rename', unit, name })
    if (m?.t === 'rename') s.rename(m.unit, m.name)
  })
  ipcMain.on('net:ally', (_e, action: unknown, other: unknown) => {
    const m = parseClientMsg({ t: 'ally', action, other })
    if (m?.t === 'ally') s.ally(m.action, m.other)
  })
  ipcMain.on('net:treaty', (_e, action: unknown, other: unknown, o: unknown) => {
    const rec = typeof o === 'object' && o !== null ? (o as Record<string, unknown>) : {}
    const m = parseClientMsg({ t: 'treaty', action, other, clauses: rec['clauses'], id: rec['id'] })
    if (m?.t === 'treaty') s.treaty(m.action, m.other, { ...(m.clauses ? { clauses: m.clauses } : {}), ...(m.id !== undefined ? { id: m.id } : {}) })
  })
  ipcMain.on('net:help', (_e, bot: unknown, unit: unknown, to: unknown) => {
    const m = parseClientMsg({ t: 'help', bot, unit, ...(to === undefined || to === null ? {} : { to }) })
    if (m?.t === 'help') s.help(m.bot, m.unit, m.to)
  })
  ipcMain.on('net:getReplay', () => s.getReplay())
  ipcMain.on('net:chat', (_e, to: unknown, text: unknown) => {
    const m = parseClientMsg({ t: 'chat', to, text })
    if (m?.t === 'chat') s.chat(m.to, m.text)
  })
  ipcMain.handle('net:adminChats', () => s.adminChats())
  ipcMain.handle('net:adminInfo', () => s.adminInfo())
  ipcMain.handle('net:debugSnapshot', () => s.debugSnapshot())
  ipcMain.handle('net:adminEdit', (_e, raw: unknown) => {
    const edit = parseAdminEdit(raw)
    return edit ? s.adminEdit(edit) : { ok: false, error: 'Некоректна правка' }
  })
  ipcMain.handle('net:rollback', (_e, turn: unknown, phase: unknown) => {
    const okTurn = typeof turn === 'number' && Number.isInteger(turn) && turn >= 1 && turn <= 100000
    if (!okTurn || (phase !== 'move' && phase !== 'retreat' && phase !== 'paint' && phase !== 'form')) return { ok: false, error: 'Некоректна точка відкату' }
    return s.rollback(turn, phase)
  })
  ipcMain.on('net:paper', (_e, o: unknown) => {
    const rec = typeof o === 'object' && o !== null ? (o as Record<string, unknown>) : {}
    const m = parseClientMsg(o === null ? { t: 'paper', withdraw: true } : { t: 'paper', title: rec['title'], text: rec['text'], photo: rec['photo'] })
    if (m?.t !== 'paper') return
    if ('withdraw' in m) return s.paper(null)
    const { title, text, photo } = m
    s.paper({ title, text, ...(photo ? { photo } : {}) })
  })
  const badRequest = { ok: false, error: 'Некоректне повідомлення' } as const
  ipcMain.handle('net:reviewPaper', (_e, power: unknown, raw: unknown) => {
    const id = str(power)
    const verdict = raw === null ? null : parseVerdict(raw)
    if (!id) return badRequest
    if (raw !== null && !verdict) return { ok: false, error: 'Некоректна оцінка газети' }
    return s.reviewPaper(id, verdict)
  })
  ipcMain.handle('net:setStability', (_e, power: unknown, value: unknown, reason: unknown) => {
    const id = str(power)
    if (!id || typeof value !== 'number') return badRequest
    return s.setStability(id, value, typeof reason === 'string' ? reason : undefined)
  })
  ipcMain.handle('net:setDecay', (_e, n: unknown) => (typeof n === 'number' ? s.setDecay(n) : badRequest))
  ipcMain.on('net:leave', () => void s.leave())
}

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1000,
    minHeight: 640,
    backgroundColor: '#15110c',
    autoHideMenuBar: true,
    title: 'Diplomatych',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })
  // Вікно показує лише власний інтерфейс: нові вікна й перехід на сторонні адреси заборонені
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (e, url) => {
    if (url !== win.webContents.getURL()) e.preventDefault()
  })
  const library = fileLibrary(join(app.getPath('userData'), 'maps'))
  const stats = fileStatsStore(app.getPath('userData'))
  registerIpc(win, library, stats)
  registerStats(stats)
  registerMapFiles(win)
  registerMapLibrary(win, library)
  registerReportFile(win)
  registerVersions(win)
  if (process.env['ELECTRON_RENDERER_URL']) win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  else win.loadFile(join(__dirname, '../renderer/index.html'))
}

app.whenReady().then(createWindow)
// Cmd+Q на Mac закриває програму без події `window-all-closed`, тож із грою прощаємось тут:
// дописати збереження, відпустити гравців, закрити порт на роутері
let left = false
app.on('will-quit', (e) => {
  if (left) return
  left = true
  e.preventDefault()
  // Через setImmediate, бо доки триває сама подія, Electron повторний quit() пропускає і програма лишається висіти
  void (session?.leave() ?? Promise.resolve()).finally(() => setImmediate(() => app.quit()))
})
