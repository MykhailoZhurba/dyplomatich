import { useState } from 'react'
import type { BotLevel } from '../bot'
import type { GameMap } from '../core'
import type { HostInfo } from '../shared/api'
import type { PlayerView } from '../shared/protocol'
import { GameSetupPanel } from './GameSetup'
import { DEFAULT_DRAFT, draftToSetup, type SetupDraft } from './setupDraft'
import { powerName, safe, t, tr, useLang } from './i18n'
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
  const [level, setLevel] = useState<BotLevel>('easy')
  const [draft, setDraft] = useState<SetupDraft>(DEFAULT_DRAFT)
  const taken = new Map(view.players.filter((p) => p.power).map((p) => [p.power as string, safe(p.name)]))
  const botPowers = new Set(view.bots.map((b) => b.power))
  const copy = async () => {
    if (!info) return
    await navigator.clipboard.writeText(info.invite).catch(() => undefined)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }
  const watching = view.spectator === true
  const spectators = view.players.filter((p) => p.spectator)
  const ready = taken.size > 0 || botPowers.size > 0
  // Налаштування діють у момент старту: лише тоді відомо, хто яку державу зайняв
  const claimed = map.powers.filter((p) => taken.has(p) || botPowers.has(p))
  // Прибрана, але вже зайнята держава лишається в списку, щоб хост міг повернути її в «нейтральну»
  const listed = map.powers.filter((p) => !claimed.includes(p) || draft.removed.includes(p))
  const clash = draft.removed.some((p) => claimed.includes(p))
  const checked = draftToSetup(map, draft)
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
        {watching && <p className="hint">{t('room.spectatorHint')}</p>}
        {isHost && <label>{t('solo.level')}<select value={level} onChange={(e) => setLevel(e.target.value as BotLevel)}>
          <option value="easy">{t('solo.level.easy')}</option>
          <option value="medium">{t('solo.level.medium')}</option>
          <option value="hard">{t('solo.level.hard')}</option>
          <option value="veteran">{t('solo.level.veteran')}</option>
        </select></label>}
        <div className="powers">
          {map.powers.map((p) => {
            const holder = taken.get(p)
            const mine = view.yourPower === p
            const isBot = botPowers.has(p)
            return (
              <span key={p} className="row">
                <button className={mine ? 'power mine' : 'power'} disabled={(!!holder && !mine) || isBot || watching} onClick={() => window.net?.claim(p)}
                  style={{ borderColor: mapView.powers[p]?.color }}>
                  <span className="dot" style={{ background: mapView.powers[p]?.color }} />
                  {powerName(mapView.powers[p], p)}
                  {holder && <small> · {holder}</small>}
                  {isBot && <small> · {t('bots.tag')}</small>}
                </button>
                {isHost && isBot && <button className="small danger" onClick={() => window.net?.removeBot(p)}>{t('bots.remove')}</button>}
                {isHost && !isBot && !holder && <button className="small" onClick={() => window.net?.addBot(p, level)}>{t('bots.add')}</button>}
              </span>
            )
          })}
        </div>
        {isHost
          ? <GameSetupPanel map={map} view={mapView} draft={draft} onChange={setDraft} unclaimed={listed} keep={claimed} />
          : <p className="hint">{t('room.neutralNote')}</p>}
        {isHost && (clash || !checked.ok) && <p className="error" role="alert">{clash ? t('setup.claimedRemoved') : tr(checked.ok ? '' : checked.error)}</p>}
        <h3>{t('room.players')}</h3>
        <ul className="log">
          {view.players.filter((p) => !p.spectator).map((p) => (
            <li key={p.id}>{p.name} {p.connected ? '' : t('room.offline')} {p.power ? `— ${powerName(mapView.powers[p.power], p.power)}` : ''}</li>
          ))}
        </ul>
        {spectators.length > 0 && <p className="hint">{t('room.spectators', { n: spectators.length })}: {spectators.map((p) => safe(p.name)).join(', ')}</p>}
        <div className="row">
          {isHost
            ? <button className="primary" disabled={!ready || !checked.ok || clash} onClick={() => checked.ok && window.net?.start(checked.setup)}>{t('room.start')}</button>
            : <span className="hint">{t('room.waitHost')}</span>}
          <button className="ghost" onClick={onLeave}>{t('common.leave')}</button>
        </div>
      </section>
    </div>
  )
}
