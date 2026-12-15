import { useState } from 'react'
import type { BotLevel } from '../bot'
import { Backdrop } from './Backdrop'
import { Guide } from './Guide'
import { MapEditor } from './editor/MapEditor'
import { LangSwitch } from './LangSwitch'
import { LocalGame } from './LocalGame'
import { SoloSetup } from './SoloSetup'
import { NetApp } from './NetApp'
import { getStreamer, mapTitle, setStreamer, t, useLang } from './i18n'
import { DEFAULT_MAP_ID, MAPS } from './mapData'
import { leaveWithConfirm } from './leaveGuard'
import { loadLocalSave, type LocalSave } from './localSave'

type Mode = 'menu' | 'local' | 'solo' | 'host' | 'join' | 'editor' | 'guide'

/** Пункт головного меню: назва і пояснення одним рядком */
function MenuItem({ title, note, onClick, disabled, primary }: { title: string; note: string; onClick: () => void; disabled?: boolean; primary?: boolean }) {
  return (
    <button className={`menu-item${primary ? ' primary' : ''}`} disabled={disabled} onClick={onClick}>
      <span className="menu-title">{title}</span>
      <span className="menu-note">{note}</span>
    </button>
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
  // Партія, яку продовжуємо з меню: передається лише першому запуску LocalGame
  const [resumed, setResumed] = useState<LocalSave | null>(null)
  const saved = mode === 'menu' ? loadLocalSave(localStorage, (id) => id in MAPS) : null
  const resume = (s: LocalSave) => {
    setResumed(s)
    setMapId(s.mapId)
    setSoloPower(s.mode === 'solo' ? (s.human ?? null) : null)
    if (s.botLevel) setSoloLevel(s.botLevel)
    setSession((n) => n + 1)
    setMode(s.mode)
  }
  const restart = () => {
    if (!window.confirm(t('app.restartConfirm'))) return
    setSession((s) => s + 1)
    setSoloPower(null)
    setResumed(null)
  }
  const returnToMenu = () => { setMode('menu'); setSoloPower(null); setResumed(null) }
  const matchActive = mode === 'local' || (mode === 'solo' && !!soloPower)
  const leaveGame = () => leaveWithConfirm(matchActive, () => window.confirm(t('gameMenu.localLeaveConfirm')), returnToMenu)
  const hasNet = typeof window !== 'undefined' && !!window.net
  return (
    <div className="app">
      {(mode === 'menu' || mode === 'guide') && <Backdrop />}
      <header className="topbar">
        <h1 className="brand">DIPLOMATYCH <small>{t(`app.mode.${mode}`)}</small></h1>
        <div className="spacer" />
        {mode === 'local' && (
          <select value={mapId} onChange={(e) => { setResumed(null); setMapId(e.target.value) }} aria-label={t('app.map')}>
            {Object.keys(MAPS).map((id) => <option key={id} value={id}>{mapTitle(id)}</option>)}
          </select>
        )}
        {matchActive && <button className="ghost danger" onClick={restart}>{t('app.restart')}</button>}
        {(mode === 'local' || mode === 'solo' || mode === 'editor' || mode === 'guide') && <button className="ghost" onClick={leaveGame}>{t('app.menu')}</button>}
        <LangSwitch />
      </header>
      {mode === 'menu' && (
        <div className="menu">
          <section className="card form-card">
            <h2>{t('menu.start')}</h2>
            {saved && <MenuItem primary onClick={() => resume(saved)} title={t('menu.continue')} note={t('menu.note.continue', { mode: t(saved.mode === 'solo' ? 'menu.solo' : 'menu.local'), map: mapTitle(saved.mapId), turn: saved.game.turn })} />}
            <MenuItem primary={!saved} onClick={() => setMode('solo')} title={t('menu.solo')} note={t('menu.note.solo')} />
            <MenuItem disabled={!hasNet} onClick={() => setMode('host')} title={t('menu.create')} note={t('menu.note.create')} />
            <MenuItem disabled={!hasNet} onClick={() => setMode('join')} title={t('menu.join')} note={t('menu.note.join')} />
            <MenuItem onClick={() => setMode('local')} title={t('menu.local')} note={t('menu.note.local')} />
            <MenuItem onClick={() => setMode('editor')} title={t('menu.editor')} note={t('menu.note.editor')} />
            <MenuItem onClick={() => setMode('guide')} title={t('menu.guide')} note={t('menu.note.guide')} />
            <MenuItem onClick={() => setStreamer(!getStreamer())} title={t(getStreamer() ? 'streamer.on' : 'streamer.off')} note={t('streamer.note')} />
            {!hasNet && <p className="hint">{t('menu.noNet')}</p>}
          </section>
        </div>
      )}
      {mode === 'local' && <LocalGame key={`${session}-${mapId}`} map={MAPS[mapId]!.map} mapId={mapId} initial={resumed ?? undefined} view={MAPS[mapId]!.view} onExit={returnToMenu} />}
      {mode === 'solo' && !soloPower && <SoloSetup mapId={mapId} onMap={setMapId} onStart={(power, level) => { setSoloLevel(level); setSoloPower(power) }} />}
      {mode === 'solo' && soloPower && <LocalGame key={`solo-${session}-${mapId}`} map={MAPS[mapId]!.map} mapId={mapId} initial={resumed ?? undefined} view={MAPS[mapId]!.view} human={soloPower} botLevel={soloLevel} onExit={returnToMenu} />}
      {mode === 'guide' && <Guide onBack={() => setMode('menu')} />}
      {mode === 'editor' && <MapEditor />}
      {(mode === 'host' || mode === 'join') && <NetApp mode={mode} onExit={() => setMode('menu')} />}
    </div>
  )
}
