import { useState } from 'react'
import { Backdrop } from './Backdrop'
import { Guide } from './Guide'
import { MapEditor } from './editor/MapEditor'
import { LocalGame } from './LocalGame'
import { NetApp } from './NetApp'
import { DEFAULT_MAP_ID, MAPS } from './mapData'

type Mode = 'menu' | 'local' | 'host' | 'join' | 'editor' | 'guide'

export function App() {
  const [mode, setMode] = useState<Mode>('menu')
  // Нова сесія = новий key: React скидає весь стан гри (хід, накази, союзи, журнал).
  const [session, setSession] = useState(0)
  const [mapId, setMapId] = useState(DEFAULT_MAP_ID)
  const restart = () => {
    if (window.confirm('Почати гру заново? Поточна партія буде втрачена.')) setSession((s) => s + 1)
  }
  const hasNet = typeof window !== 'undefined' && !!window.net
  return (
    <div className="app">
      {(mode === 'menu' || mode === 'guide') && <Backdrop />}
      <header className="topbar">
        <h1 className="brand">DIPLOMATYCH <small>{{ menu: 'головне меню', local: 'локальна партія', host: 'хост', join: 'гравець', editor: 'редактор карти', guide: 'інструкція' }[mode]}</small></h1>
        <div className="spacer" />
        {mode === 'local' && (
          <select value={mapId} onChange={(e) => setMapId(e.target.value)} aria-label="Карта">
            {Object.entries(MAPS).map(([id, m]) => <option key={id} value={id}>{m.title}</option>)}
          </select>
        )}
        {mode === 'local' && <button className="ghost danger" onClick={restart}>↺ Почати заново</button>}
        {(mode === 'local' || mode === 'editor' || mode === 'guide') && <button className="ghost" onClick={() => setMode('menu')}>Меню</button>}
      </header>
      {mode === 'menu' && (
        <div className="menu">
          <section className="card form-card">
            <h2>Почати</h2>
            <button className="primary" disabled={!hasNet} onClick={() => setMode('host')}>Створити гру по мережі</button>
            <button disabled={!hasNet} onClick={() => setMode('join')}>Приєднатися за кодом</button>
            <button className="ghost" onClick={() => setMode('local')}>Локальна партія на одному ПК</button>
            <button className="ghost" onClick={() => setMode('editor')}>Редактор карти</button>
            <button className="ghost" onClick={() => setMode('guide')}>Інструкція</button>
            {!hasNet && <p className="hint">Мережева гра працює лише в застосунку (Electron), не в браузері.</p>}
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
