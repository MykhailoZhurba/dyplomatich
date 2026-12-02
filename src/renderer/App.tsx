import { useState } from 'react'
import { LocalGame } from './LocalGame'
import { demoMap, demoView } from './mapData'

export function App() {
  // Нова сесія = новий key: React скидає весь стан гри (хід, накази, союзи, журнал).
  const [session, setSession] = useState(0)
  const restart = () => {
    if (window.confirm('Почати гру заново? Поточна партія буде втрачена.')) setSession((s) => s + 1)
  }
  return (
    <div className="app">
      <header className="topbar">
        <h1 className="brand">DYPLOMATICH <small>локальна партія</small></h1>
        <div className="spacer" />
        <button className="ghost danger" onClick={restart}>↺ Почати заново</button>
      </header>
      <LocalGame key={session} map={demoMap} view={demoView} />
    </div>
  )
}
