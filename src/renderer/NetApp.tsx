import { useEffect, useRef, useState } from 'react'
import type { HostInfo } from '../shared/api'
import type { PlayerView } from '../shared/protocol'
import { useAdminUi } from './admin/AdminPanel'
import { useChat } from './Chat'
import { Lobby } from './Lobby'
import { NetGame } from './NetGame'
import { WaitingRoom } from './WaitingRoom'
import { powerName, t, tr, useLang } from './i18n'
import { nextSummaryBase, type SummaryBase } from './summaryBase'
import { LEADER_NAME, useNotifications } from './useNotifications'
import { Newspaper } from './press/Newspaper'
import { usePress } from './press/usePress'
import { CHAT_SYSTEM } from '../shared/protocol'
import { useSummaryUi } from './useTurnSummary'
import { isCustomMapId } from '../shared/customMap'
import { makeCustomPack, registerPack, useMapPack } from './mapRegistry'
import { ICON } from './icon'
import { getSettings } from './settings'
import { X } from 'lucide-react'

/** Повідомлення main під час перепідключення (src/main/session.ts) */
const RECONNECTING = 'Зв’язок із грою втрачено, перепідключаюся…'

/** Мережева гра: лобі → кімната очікування → партія */
export function NetApp({ mode, onExit }: { mode: 'host' | 'join'; onExit: () => void }) {
  useLang()
  const [connected, setConnected] = useState(false)
  const [info, setInfo] = useState<HostInfo | null>(null)
  /** Ключ партії на цьому ПК: від хоста (слот збереження) чи з коду запрошення. До нього прив'язані приватні мітки й незздані чернетки */
  const [gameKey, setGameKey] = useState<string | undefined>()
  const [view, setView] = useState<PlayerView | null>(null)
  const [error, setError] = useState('')
  const leader = !!view?.players.some((p) => p.id === view.you && p.leader)
  const chat = useChat(view?.yourPower ?? null, view?.you, leader)
  // Газети й чернетка живуть тут з тієї ж причини, що й чат
  const press = usePress(view)
  const admin = useAdminUi()
  // Підсумок ходу живе тут, бо NetGame перемонтовується щофази: дошка до розрахунку й вікно підсумку не губляться
  const summaryUi = useSummaryUi()
  const [summaryBase, setSummaryBase] = useState<SummaryBase | null>(null)
  const lastView = useRef<PlayerView | null>(null)
  const seenSummary = useRef<number | null | 'init'>('init')
  const pack = useMapPack(view?.mapId ?? '')
  const readyPack = pack && pack !== 'loading' ? pack : null
  useNotifications(view, readyPack?.map ?? null, chat.messages, (p) => (p === LEADER_NAME ? t('leader.name') : p === CHAT_SYSTEM ? t('chat.system') : powerName(readyPack?.view.powers[p], p)))
  const toast = error && <button type="button" className="toast" role="alert" title={t('common.close')} onClick={() => setError('')}>{tr(error)} <X {...ICON} /></button>

  useEffect(() => {
    const net = window.net
    if (!net) return
    const off1 = net.onView((v) => {
      const prev = lastView.current
      lastView.current = v
      setSummaryBase((b) => nextSummaryBase(b, prev, v))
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
    press.reset()
    admin.setOpen(false)
    lastView.current = null
    seenSummary.current = 'init'
    setSummaryBase(null)
    summaryUi.close()
    onExit()
  }

  // Новий підсумок відкривається сам; той, що вже був при вході чи перепідключенні, лише запам'ятовується
  const summaryId = view?.lastSummary?.id ?? null
  useEffect(() => {
    if (!view) return
    if (getSettings().autoSummary && seenSummary.current !== 'init' && summaryId !== null && summaryId !== seenSummary.current) summaryUi.show()
    seenSummary.current = summaryId
  }, [view !== null, summaryId])

  if (!connected) {
    return (
      <>
        {toast}
        <Lobby mode={mode} onBack={onExit}
          onHosted={(i) => { setInfo(i); setGameKey(i.gameKey); setConnected(true) }}
          onJoined={(key) => { setGameKey(key); setConnected(true) }} />
      </>
    )
  }
  if (!view) return <div className="menu"><p className="card hint">{t('net.connecting')}</p></div>
  if (pack === 'loading' || (!pack && isCustomMapId(view.mapId))) return <div className="menu"><p className="card hint">{t('maps.loading')}</p><button onClick={leave}>{t('common.leave')}</button></div>
  if (!pack) return <div className="menu"><p className="card hint">{t('net.unknownMap', { id: view.mapId })}</p><button onClick={leave}>{t('common.leave')}</button></div>
  return (
    <>
      {toast}
      {view.started
        ? <NetGame key={`${view.state.turn}-${view.state.phase}-${view.yourPower}`} view={view} map={pack.map} mapView={pack.view} isHost={mode === 'host'} gameKey={gameKey} chat={chat} admin={admin} summaryUi={summaryUi} summaryBase={summaryBase} press={press} onLeave={leave} />
        : <WaitingRoom view={view} map={pack.map} mapView={pack.view} info={info} isHost={mode === 'host'} onLeave={leave} />}
      {view.started && view.led && <Newspaper press={press} looks={pack.view.powers} order={pack.map.powers} startWeek={view.state.options?.startWeek} />}
    </>
  )
}
