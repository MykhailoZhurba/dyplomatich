import { useState } from 'react'
import type { GameMap } from '../core'
import type { HostInfo } from '../shared/api'
import type { PlayerView } from '../shared/protocol'
import { powerName, t, tr, useLang } from './i18n'
import type { MapView } from './mapData'

interface Props {
  view: PlayerView
  map: GameMap
  mapView: MapView
  info: HostInfo | null
  isHost: boolean
  onLeave: () => void
}

/** Кімната очікування: код запрошення, вибір держав, старт від хоста */
export function WaitingRoom({ view, map, mapView, info, isHost, onLeave }: Props) {
  useLang()
  const [copied, setCopied] = useState(false)
  const taken = new Map(view.players.filter((p) => p.power).map((p) => [p.power as string, p.name]))
  const copy = async () => {
    if (!info) return
    await navigator.clipboard.writeText(info.invite).catch(() => undefined)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }
  const ready = [...taken.keys()].length > 0
  return (
    <div className="menu">
      <section className="card form-card">
        <h2>{t('room.title')}</h2>
        {isHost && info && (
          <>
            <p>{t('room.sendCode')}</p>
            <div className="row">
              <code className="invite">{info.invite}</code>
              <button className="small" onClick={copy}>{copied ? t('room.copied') : t('room.copy')}</button>
            </div>
            {!info.upnp && info.advice && <p className="error">{tr(info.advice)}</p>}
          </>
        )}
        <h3>{t('room.pickPower')}</h3>
        <div className="powers">
          {map.powers.map((p) => {
            const holder = taken.get(p)
            const mine = view.yourPower === p
            return (
              <button key={p} className={mine ? 'power mine' : 'power'} disabled={!!holder && !mine} onClick={() => window.net?.claim(p)}
                style={{ borderColor: mapView.powers[p]?.color }}>
                <span className="dot" style={{ background: mapView.powers[p]?.color }} />
                {powerName(mapView.powers[p], p)}
                {holder && <small> · {holder}</small>}
              </button>
            )
          })}
        </div>
        <h3>{t('room.players')}</h3>
        <ul className="log">
          {view.players.map((p) => (
            <li key={p.id}>{p.name} {p.connected ? '' : t('room.offline')} {p.power ? `— ${powerName(mapView.powers[p.power], p.power)}` : ''}</li>
          ))}
        </ul>
        <div className="row">
          {isHost
            ? <button className="primary" disabled={!ready} onClick={() => window.net?.start()}>{t('room.start')}</button>
            : <span className="hint">{t('room.waitHost')}</span>}
          <button className="ghost" onClick={onLeave}>{t('common.leave')}</button>
        </div>
      </section>
    </div>
  )
}
