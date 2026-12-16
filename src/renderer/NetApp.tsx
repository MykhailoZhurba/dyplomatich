import { useEffect, useState } from 'react'
import type { HostInfo } from '../shared/api'
import type { PlayerView } from '../shared/protocol'
import { useAdminUi } from './admin/AdminPanel'
import { useChat } from './Chat'
import { Lobby } from './Lobby'
import { NetGame } from './NetGame'
import { WaitingRoom } from './WaitingRoom'
import { t, tr, useLang } from './i18n'
import { isCustomMapId } from '../shared/customMap'
import { inviteGameKey } from './draftStore'
import { makeCustomPack, registerPack, useMapPack } from './mapRegistry'

/** Повідомлення main під час перепідключення (src/main/session.ts) */
const RECONNECTING = 'Зв’язок із грою втрачено, перепідключаюся…'

/** Мережева гра: лобі → кімната очікування → партія */
export function NetApp({ mode, onExit }: { mode: 'host' | 'join'; onExit: () => void }) {
  useLang()
  const [connected, setConnected] = useState(false)
  const [info, setInfo] = useState<HostInfo | null>(null)
  /** Стабільний ключ гри на цьому ПК для збережених чернеток: хеш коду запрошення */
  const [gameKey, setGameKey] = useState<string | undefined>()
  const [view, setView] = useState<PlayerView | null>(null)
  const [error, setError] = useState('')
  const chat = useChat(view?.yourPower ?? null)
  const admin = useAdminUi()
  const pack = useMapPack(view?.mapId ?? '')
  const toast = error && <button type="button" className="toast" role="alert" title={t('common.close')} onClick={() => setError('')}>{tr(error)} <span aria-hidden="true">✕</span></button>

  useEffect(() => {
    const net = window.net
    if (!net) return
    const off1 = net.onView((v) => {
      setView(v)
      if (!v) setConnected(false)
      // Зв'язок повернувся: підказку про перепідключення ховаємо
      else setError((e) => (e === RECONNECTING ? '' : e))
    })
    const off2 = net.onError((m) => setError(m))
    // Власна карта, якої немає в бібліотеці гравця, приходить від хоста
    const off3 = net.onMap((m) => registerPack(m.id, makeCustomPack(m.title, m.map, m.view)))
    return () => {
      off1()
      off2()
      off3()
    }
  }, [])

  const leave = () => {
    window.net?.leave()
    setConnected(false)
    setView(null)
    setInfo(null)
    setGameKey(undefined)
    chat.reset()
    admin.setOpen(false)
    onExit()
  }

  if (!connected) {
    return (
      <>
        {toast}
        <Lobby mode={mode} onBack={onExit}
          onHosted={(i) => { setInfo(i); setGameKey(inviteGameKey(i.invite)); setConnected(true) }}
          onJoined={(invite) => { setGameKey(inviteGameKey(invite)); setConnected(true) }} />
      </>
    )
  }
  if (!view) return <div className="menu"><p className="hint">{t('net.connecting')}</p></div>
  if (pack === 'loading' || (!pack && isCustomMapId(view.mapId))) return <div className="menu"><p className="hint">{t('maps.loading')}</p><button onClick={leave}>{t('common.leave')}</button></div>
  if (!pack) return <div className="menu"><p className="hint">{t('net.unknownMap', { id: view.mapId })}</p><button onClick={leave}>{t('common.leave')}</button></div>
  return (
    <>
      {toast}
      {view.started
        ? <NetGame key={`${view.state.turn}-${view.state.phase}`} view={view} map={pack.map} mapView={pack.view} isHost={mode === 'host'} gameKey={gameKey} chat={chat} admin={admin} onLeave={leave} />
        : <WaitingRoom view={view} map={pack.map} mapView={pack.view} info={info} isHost={mode === 'host'} onLeave={leave} />}
    </>
  )
}
