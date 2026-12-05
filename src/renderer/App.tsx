import { useState } from 'react'
import { Backdrop } from './Backdrop'
import { Guide } from './Guide'
import { MapEditor } from './editor/MapEditor'
import { LangSwitch } from './LangSwitch'
import { LocalGame } from './LocalGame'
import { NetApp } from './NetApp'
import { mapTitle, t, useLang } from './i18n'
import { DEFAULT_MAP_ID, MAPS } from './mapData'

type Mode = 'menu' | 'local' | 'host' | 'join' | 'editor' | 'guide'

export function App() {
  useLang()
  const [mode, setMode] = useState<Mode>('menu')
  // Нова сесія = новий key: React скидає весь стан гри (хід, накази, союзи, журнал).
  const [session, setSession] = useState(0)
  const [mapId, setMapId] = useState(DEFAULT_MAP_ID)
  const restart = () => {
    if (window.confirm(t('app.restartConfirm'))) setSession((s) => s + 1)
  }
  const hasNet = typeof window !== 'undefined' && !!window.net
  return (
    <div className="app">
      {(mode === 'menu' || mode === 'guide') && <Backdrop />}
      <header className="topbar">
        <h1 className="brand">DIPLOMATYCH <small>{t(`app.mode.${mode}`)}</small></h1>
        <div className="spacer" />
        {mode === 'local' && (
          <select value={mapId} onChange={(e) => setMapId(e.target.value)} aria-label={t('app.map')}>
            {Object.keys(MAPS).map((id) => <option key={id} value={id}>{mapTitle(id)}</option>)}
          </select>
        )}
        {mode === 'local' && <button className="ghost danger" onClick={restart}>{t('app.restart')}</button>}
        {(mode === 'local' || mode === 'editor' || mode === 'guide') && <button className="ghost" onClick={() => setMode('menu')}>{t('app.menu')}</button>}
        <LangSwitch />
      </header>
      {mode === 'menu' && (
        <div className="menu">
          <section className="card form-card">
            <h2>{t('menu.start')}</h2>
            <button className="primary" disabled={!hasNet} onClick={() => setMode('host')}>{t('menu.create')}</button>
            <button disabled={!hasNet} onClick={() => setMode('join')}>{t('menu.join')}</button>
            <button className="ghost" onClick={() => setMode('local')}>{t('menu.local')}</button>
            <button className="ghost" onClick={() => setMode('editor')}>{t('menu.editor')}</button>
            <button className="ghost" onClick={() => setMode('guide')}>{t('menu.guide')}</button>
            {!hasNet && <p className="hint">{t('menu.noNet')}</p>}
          </section>
        </div>
      )}
      {mode === 'local' && <LocalGame key={`${session}-${mapId}`} map={MAPS[mapId]!.map} view={MAPS[mapId]!.view} />}
      {mode === 'guide' && <Guide onBack={() => setMode('menu')} />}
      {mode === 'editor' && <MapEditor />}
      {(mode === 'host' || mode === 'join') && <NetApp mode={mode} onExit={() => setMode('menu')} />}
    </div>
  )
}
