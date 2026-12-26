import { contextBridge, ipcRenderer, webFrame } from 'electron'
import type { AttentionApi, MapFileApi, MapLibraryApi, NetApi, ReportFileApi, ScreenModeApi, StatsApi, UiZoomApi } from '../shared/api'
import { parseUiScale } from '../shared/uiScale'
import type { VersionsApi } from '../shared/versions'

// Єдиний міст між renderer і main: лише перелічені виклики, без прямого доступу до Node
const net: NetApi = {
  host: (o) => ipcRenderer.invoke('net:host', o),
  join: (o) => ipcRenderer.invoke('net:join', o),
  savedGames: () => ipcRenderer.invoke('net:savedGames'),
  resume: (o) => ipcRenderer.invoke('net:resume', o),
  deleteSave: (id) => ipcRenderer.invoke('net:deleteSave', id),
  renameSave: (id, label) => ipcRenderer.invoke('net:renameSave', id, label),
  exportSave: (id) => ipcRenderer.invoke('net:exportSave', id),
  importSave: () => ipcRenderer.invoke('net:importSave'),
  claim: (power, role) => ipcRenderer.send('net:claim', power, role),
  setSeat: (player, power, role) => ipcRenderer.invoke('net:setSeat', player, power, role),
  draw: (vote) => ipcRenderer.send('net:draw', vote),
  start: (setup) => ipcRenderer.send('net:start', setup),
  force: (at) => ipcRenderer.send('net:force', at),
  setDeadline: (o) => ipcRenderer.invoke('net:setDeadline', o),
  addBot: (power, level) => ipcRenderer.send('net:addBot', power, level),
  removeBot: (power) => ipcRenderer.send('net:removeBot', power),
  orders: (orders, betray) => ipcRenderer.send('net:orders', orders, betray),
  retreats: (choices) => ipcRenderer.send('net:retreats', choices),
  form: (builds, disbands) => ipcRenderer.send('net:form', builds, disbands),
  setName: (name) => ipcRenderer.send('net:setName', name),
  rename: (unit, name) => ipcRenderer.send('net:rename', unit, name),
  ally: (action, other) => ipcRenderer.send('net:ally', action, other),
  treaty: (action, other, o) => ipcRenderer.send('net:treaty', action, other, o),
  help: (bot, unit, to) => ipcRenderer.send('net:help', bot, unit, to),
  chat: (to, text) => ipcRenderer.send('net:chat', to, text),
  adminChats: () => ipcRenderer.invoke('net:adminChats'),
  adminInfo: () => ipcRenderer.invoke('net:adminInfo'),
  debugSnapshot: () => ipcRenderer.invoke('net:debugSnapshot'),
  adminEdit: (edit) => ipcRenderer.invoke('net:adminEdit', edit),
  rollback: (turn, phase) => ipcRenderer.invoke('net:rollback', turn, phase),
  paper: (o) => ipcRenderer.send('net:paper', o),
  reviewPaper: (power, verdict) => ipcRenderer.invoke('net:reviewPaper', power, verdict),
  setStability: (power, value, reason) => ipcRenderer.invoke('net:setStability', power, value, reason),
  setDecay: (n) => ipcRenderer.invoke('net:setDecay', n),
  onPapers: (cb) => {
    const h = (_: unknown, m: Parameters<typeof cb>[0]) => cb(m)
    ipcRenderer.on('net:papers', h)
    return () => ipcRenderer.removeListener('net:papers', h)
  },
  leave: () => ipcRenderer.send('net:leave'),
  onView: (cb) => {
    const h = (_: unknown, v: Parameters<typeof cb>[0]) => cb(v)
    ipcRenderer.on('net:view', h)
    return () => ipcRenderer.removeListener('net:view', h)
  },
  onChat: (cb) => {
    const h = (_: unknown, m: Parameters<typeof cb>[0]) => cb(m)
    ipcRenderer.on('net:chat', h)
    return () => ipcRenderer.removeListener('net:chat', h)
  },
  getReplay: () => ipcRenderer.send('net:getReplay'),
  onReplay: (cb) => {
    const h = (_: unknown, f: Parameters<typeof cb>[0]) => cb(f)
    ipcRenderer.on('net:replay', h)
    return () => ipcRenderer.removeListener('net:replay', h)
  },
  onMap: (cb) => {
    const h = (_: unknown, m: Parameters<typeof cb>[0]) => cb(m)
    ipcRenderer.on('net:map', h)
    return () => ipcRenderer.removeListener('net:map', h)
  },
  onError: (cb) => {
    const h = (_: unknown, m: string) => cb(m)
    ipcRenderer.on('net:error', h)
    return () => ipcRenderer.removeListener('net:error', h)
  }
}

contextBridge.exposeInMainWorld('net', net)

const mapFiles: MapFileApi = {
  save: (o) => ipcRenderer.invoke('mapFile:save', o),
  open: () => ipcRenderer.invoke('mapFile:open')
}
contextBridge.exposeInMainWorld('mapFiles', mapFiles)

const mapLibrary: MapLibraryApi = {
  list: () => ipcRenderer.invoke('maps:list'),
  get: (id) => ipcRenderer.invoke('maps:get', id),
  import: () => ipcRenderer.invoke('maps:import'),
  add: (o) => ipcRenderer.invoke('maps:add', o),
  remove: (id) => ipcRenderer.invoke('maps:remove', id)
}
contextBridge.exposeInMainWorld('mapLibrary', mapLibrary)

const reportFile: ReportFileApi = { save: (o) => ipcRenderer.invoke('report:save', o) }
contextBridge.exposeInMainWorld('reportFile', reportFile)

const stats: StatsApi = { list: () => ipcRenderer.invoke('stats:list'), clear: () => ipcRenderer.invoke('stats:clear') }
contextBridge.exposeInMainWorld('stats', stats)
const attention: AttentionApi = { flash: (on) => ipcRenderer.send('app:attention', on) }
contextBridge.exposeInMainWorld('attention', attention)
// Масштаб інтерфейсу: webFrame діє лише на це вікно; приймаємо тільки значення зі списку
const uiZoom: UiZoomApi = {
  set: (factor) => {
    const f = parseUiScale(factor)
    if (f !== null) webFrame.setZoomFactor(f)
  }
}
contextBridge.exposeInMainWorld('uiZoom', uiZoom)
const screenMode: ScreenModeApi = {
  setFullscreen: (on) => ipcRenderer.send('app:fullscreen', on === true),
  onChange: (cb) => {
    const h = (_: unknown, on: boolean) => cb(on)
    ipcRenderer.on('app:fullscreen', h)
    return () => ipcRenderer.removeListener('app:fullscreen', h)
  }
}
contextBridge.exposeInMainWorld('screenMode', screenMode)
const versions: VersionsApi = {
  info: () => ipcRenderer.invoke('versions:info'),
  list: (force) => ipcRenderer.invoke('versions:list', force),
  download: (version) => ipcRenderer.invoke('versions:download', version),
  cancel: (version) => ipcRenderer.send('versions:cancel', version),
  launch: (version) => ipcRenderer.invoke('versions:launch', version),
  remove: (version) => ipcRenderer.invoke('versions:remove', version),
  update: (version) => ipcRenderer.invoke('versions:update', version),
  onProgress: (cb) => {
    const h = (_: unknown, p: Parameters<typeof cb>[0]) => cb(p)
    ipcRenderer.on('versions:progress', h)
    return () => ipcRenderer.removeListener('versions:progress', h)
  }
}
contextBridge.exposeInMainWorld('versions', versions)
