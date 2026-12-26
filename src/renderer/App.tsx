import { useMemo, useState } from 'react'
import type { BotLevel } from '../bot'
import type { GameSetup } from '../core'
import { Backdrop } from './Backdrop'
import { Guide } from './Guide'
import { MapEditor } from './editor/MapEditor'
import { LangSwitch } from './LangSwitch'
import { LocalGame } from './LocalGame'
import { SoloSetup } from './SoloSetup'
import { UpdateBanner } from './UpdateBanner'
import { useAppInfo } from './useVersions'
import { Versions } from './Versions'
import { NetApp } from './NetApp'
import { Stats } from './Stats'
import { t, useLang } from './i18n'
import { DEFAULT_MAP_ID, MAPS } from './mapData'
import { MapSelect } from './MapSelect'
import { customMapOf, makeCustomPack, mapLabel, registerPack, useMapPack } from './mapRegistry'
import { leaveWithConfirm } from './leaveGuard'
import { loadLocalSave, type LocalSave } from './localSave'
import { TUTORIAL_MAP, TUTORIAL_POWER, tutorialFits } from './tutorial/start'
import { RotateCcw } from 'lucide-react'
import { HUD_ID } from './Hud'
import { ICON } from './icon'
import { SettingsPanel } from './SettingsScreen'

type Mode = 'menu' | 'local' | 'solo' | 'host' | 'join' | 'editor' | 'guide' | 'tutorial' | 'stats' | 'versions' | 'settings'

/** Пункт головного меню. Пояснення лежить у кнопці, а показується рядком унизу екрана, коли пункт під мишею чи у фокусі */
function MenuItem({ title, note, onClick, disabled, primary }: { title: string; note: string; onClick: () => void; disabled?: boolean; primary?: boolean }) {
  return (
    <li>
      <button className={`menu-item${primary ? ' featured' : ''}`} disabled={disabled} onClick={onClick}>
        <span className="menu-title">{title}</span>
        <span className="menu-note">{note}</span>
      </button>
    </li>
  )
}

export function App() {
  useLang()
  const [mode, setMode] = useState<Mode>('menu')
  // Нова сесія = новий key: React скидає весь стан гри (хід, накази, союзи, журнал).
  const [session, setSession] = useState(0)
  const [mapId, setMapId] = useState(DEFAULT_MAP_ID)
  const [soloPower, setSoloPower] = useState<string | null>(null)
  const [soloLevel, setSoloLevel] = useState<BotLevel>('easy')
  const [soloSetup, setSoloSetup] = useState<GameSetup | undefined>(undefined)
  // Партія, яку продовжуємо з меню: передається лише першому запуску LocalGame
  const [resumed, setResumed] = useState<LocalSave | null>(null)
  const saved = useMemo(() => (mode === 'menu' ? loadLocalSave(localStorage, (id) => id in MAPS) : null), [mode])
  // Навчання завжди на Європі, не на карті, яку гравець вибирав раніше
  const gameMapId = mode === 'tutorial' ? TUTORIAL_MAP : mapId
  const pack = useMapPack(gameMapId)
  const ready = pack && pack !== 'loading' ? pack : null
  const mapNote = pack === 'loading' ? t('maps.loading') : t('maps.missing')
  const resume = (s: LocalSave) => {
    if (s.customMap) registerPack(s.mapId, makeCustomPack(s.customMap.title, s.customMap.map, s.customMap.view))
    setResumed(s)
    setMapId(s.mapId)
    setSoloPower(s.mode === 'solo' ? (s.human ?? null) : null)
    if (s.botLevel) setSoloLevel(s.botLevel)
    setSession((n) => n + 1)
    setMode(s.mode)
  }
  const restart = () => {
    if (mode !== 'tutorial' && !window.confirm(t('app.restartConfirm'))) return
    setSession((s) => s + 1)
    setSoloPower(null)
    setResumed(null)
  }
  const returnToMenu = () => { setMode('menu'); setSoloPower(null); setResumed(null) }
  const matchActive = mode === 'local' || mode === 'tutorial' || (mode === 'solo' && !!soloPower)
  const [mapDirty, setMapDirty] = useState(false)
  const unsavedMap = mode === 'editor' && mapDirty
  const leaveGame = () => leaveWithConfirm(matchActive || unsavedMap, () => window.confirm(t(unsavedMap ? 'ed.discard' : 'gameMenu.localLeaveConfirm')), returnToMenu)
  const appInfo = useAppInfo()
  const [versionsFocus, setVersionsFocus] = useState<string>()
  const openVersions = (focus?: string) => { setVersionsFocus(focus); setMode('versions') }
  const hasNet = typeof window !== 'undefined' && !!window.net
  return (
    <div className="app">
      {!matchActive && mode !== 'editor' && <Backdrop dim={mode !== 'menu'} />}
      <header className="topbar">
        {mode !== 'menu' && <h1 className="brand">Diplomatych <small>{t(`app.mode.${mode}`)}</small></h1>}
        <div id={HUD_ID} className="hud-slot" />
        <div className="spacer" />
        {mode === 'local' && (
          <MapSelect value={mapId} onChange={(id) => { setResumed(null); setMapId(id) }} ariaLabel={t('app.map')} />
        )}
        {matchActive && ready && <button className="ghost" onClick={restart}><RotateCcw {...ICON} />{t('app.restart')}</button>}
        {/* У партії меню відкриває смуга стану (Hud) */}
        {mode !== 'menu' && mode !== 'host' && mode !== 'join' && !(matchActive && ready) && <button className="ghost" onClick={leaveGame}>{t('app.menu')}</button>}
        <LangSwitch />
      </header>
      {mode === 'menu' && (
        <main className="title-menu">
          <h1>Diplomatych</h1>
          {appInfo && <UpdateBanner current={appInfo.current} kind={appInfo.kind} onNews={openVersions} />}
          <ul aria-label={t('menu.start')}>
            {saved && <MenuItem primary onClick={() => resume(saved)} title={t('menu.continue')} note={t('menu.note.continue', { mode: t(saved.mode === 'solo' ? 'menu.solo' : 'menu.local'), map: mapLabel(saved.mapId, saved.customMap?.title), turn: saved.game.turn })} />}
            <MenuItem primary={!saved} onClick={() => setMode('solo')} title={t('menu.solo')} note={t('menu.note.solo')} />
            <MenuItem onClick={() => setMode('tutorial')} title={t('menu.tutorial')} note={t('menu.note.tutorial')} />
            <MenuItem disabled={!hasNet} onClick={() => setMode('host')} title={t('menu.create')} note={t(hasNet ? 'menu.note.create' : 'menu.noNet')} />
            <MenuItem disabled={!hasNet} onClick={() => setMode('join')} title={t('menu.join')} note={t(hasNet ? 'menu.note.join' : 'menu.noNet')} />
            <MenuItem onClick={() => setMode('local')} title={t('menu.local')} note={t('menu.note.local')} />
          </ul>
          <ul>
            <MenuItem onClick={() => setMode('settings')} title={t('menu.settings')} note={t('menu.note.settings')} />
            <MenuItem onClick={() => setMode('editor')} title={t('menu.editor')} note={t('menu.note.editor')} />
            <MenuItem onClick={() => setMode('stats')} title={t('menu.stats')} note={t('menu.note.stats')} />
            <MenuItem onClick={() => setMode('guide')} title={t('menu.guide')} note={t('menu.note.guide')} />
            {appInfo && <MenuItem onClick={() => openVersions()} title={t('menu.versions')} note={t('menu.note.versions', { version: appInfo.current })} />}
          </ul>
          <div className="title-foot" />
        </main>
      )}
      {(mode === 'local' || mode === 'tutorial' || (mode === 'solo' && soloPower)) && !ready && <div className="menu"><p className="card hint">{mapNote}</p></div>}
      {mode === 'tutorial' && ready && (tutorialFits(ready.map)
        ? <LocalGame key={`tutorial-${session}`} map={ready.map} mapId={TUTORIAL_MAP} view={ready.view} human={TUTORIAL_POWER} botLevel="easy" tutorial onExit={returnToMenu} />
        : <div className="menu"><p className="card hint">{t('maps.missing')}</p></div>)}
      {mode === 'solo' && !soloPower && <SoloSetup mapId={mapId} onMap={setMapId} onStart={(power, level, setup) => { setSoloLevel(level); setSoloSetup(setup); setSoloPower(power) }} />}
      {mode === 'solo' && soloPower && ready && <LocalGame key={`solo-${session}-${mapId}`} map={ready.map} mapId={mapId} customMap={customMapOf(mapId, ready)} initial={resumed ?? undefined} view={ready.view} human={soloPower} botLevel={soloLevel} setup={soloSetup} onExit={returnToMenu} />}
      {mode === 'stats' && <Stats />}
      {mode === 'settings' && <div className="menu"><SettingsPanel onBack={() => setMode('menu')} /></div>}
      {mode === 'local' && ready && <LocalGame key={`${session}-${mapId}`} map={ready.map} mapId={mapId} customMap={customMapOf(mapId, ready)} initial={resumed ?? undefined} view={ready.view} onExit={returnToMenu} />}
      {mode === 'guide' && <Guide onBack={() => setMode('menu')} />}
      {mode === 'versions' && appInfo && <Versions info={appInfo} focus={versionsFocus} onBack={() => setMode('menu')} />}
      {mode === 'editor' && <MapEditor onDirty={setMapDirty} />}
      {(mode === 'host' || mode === 'join') && <NetApp mode={mode} onExit={() => setMode('menu')} />}
    </div>
  )
}
