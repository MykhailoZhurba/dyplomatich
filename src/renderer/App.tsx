import { useState } from 'react'
import { MapEditor } from './editor/MapEditor'
import { LocalGame } from './LocalGame'
import { NetApp } from './NetApp'
import { DEFAULT_MAP_ID, MAPS } from './mapData'

type Mode = 'menu' | 'local' | 'host' | 'join' | 'editor'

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
      <header className="topbar">
        <h1 className="brand">DIPLOMATYCH <small>{{ menu: 'головне меню', local: 'локальна партія', host: 'хост', join: 'гравець', editor: 'редактор карти' }[mode]}</small></h1>
        <div className="spacer" />
        {mode === 'local' && (
          <select value={mapId} onChange={(e) => setMapId(e.target.value)} aria-label="Карта">
            {Object.entries(MAPS).map(([id, m]) => <option key={id} value={id}>{m.title}</option>)}
          </select>
        )}
        {mode === 'local' && <button className="ghost danger" onClick={restart}>↺ Почати заново</button>}
        {(mode === 'local' || mode === 'editor') && <button className="ghost" onClick={() => setMode('menu')}>Меню</button>}
      </header>
      {mode === 'menu' && (
        <div className="menu">
          <section className="card form-card">
            <h2>Почати</h2>
            <MenuItem primary disabled={!hasNet} onClick={() => setMode('host')} title="Створити гру по мережі" note="Ви хост і адмін. Отримаєте код для друзів." />
            <MenuItem disabled={!hasNet} onClick={() => setMode('join')} title="Приєднатися за кодом" note="Вставте код запрошення від хоста." />
            <MenuItem onClick={() => setMode('local')} title="Локальна партія" note="Усі держави на одному ПК: спробувати правила." />
            <MenuItem onClick={() => setMode('editor')} title="Редактор карти" note="Межі, сусіди, підписи провінцій." />
            {!hasNet && <p className="hint">Мережева гра працює лише в застосунку (Electron), не в браузері.</p>}
          </section>
        </div>
      )}
      {mode === 'local' && <LocalGame key={`${session}-${mapId}`} map={MAPS[mapId]!.map} view={MAPS[mapId]!.view} />}
      {mode === 'editor' && <MapEditor />}
      {(mode === 'host' || mode === 'join') && <NetApp mode={mode} onExit={() => setMode('menu')} />}
    </div>
  )
}
