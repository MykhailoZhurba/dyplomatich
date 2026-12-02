import { useEffect, useState } from 'react'
import type { HostInfo } from '../shared/api'
import type { PlayerView } from '../shared/protocol'
import { Lobby } from './Lobby'
import { NetGame } from './NetGame'
import { WaitingRoom } from './WaitingRoom'
import { demoMap, demoView } from './mapData'

/** Мережева гра: лобі → кімната очікування → партія */
export function NetApp({ mode, onExit }: { mode: 'host' | 'join'; onExit: () => void }) {
  const [connected, setConnected] = useState(false)
  const [info, setInfo] = useState<HostInfo | null>(null)
  const [view, setView] = useState<PlayerView | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    const net = window.net
    if (!net) return
    const off1 = net.onView((v) => {
      setView(v)
      if (!v) setConnected(false)
    })
    const off2 = net.onError((m) => setError(m))
    return () => {
      off1()
      off2()
    }
  }, [])

  const leave = () => {
    window.net?.leave()
    setConnected(false)
    setView(null)
    setInfo(null)
    onExit()
  }

  if (!connected) {
    return (
      <Lobby mode={mode} onBack={onExit}
        onHosted={(i) => { setInfo(i); setConnected(true) }}
        onJoined={() => setConnected(true)} />
    )
  }
  if (!view) return <div className="menu"><p className="hint">З’єднання…</p></div>
  return (
    <>
      {error && <div className="toast" onClick={() => setError('')}>{error}</div>}
      {view.started
        ? <NetGame key={`${view.state.turn}-${view.state.phase}`} view={view} map={demoMap} mapView={demoView} isHost={mode === 'host'} onLeave={leave} />
        : <WaitingRoom view={view} map={demoMap} mapView={demoView} info={info} isHost={mode === 'host'} onLeave={leave} />}
    </>
  )
}
