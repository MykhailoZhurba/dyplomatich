import { useState } from 'react'
import type { BotLevel } from '../bot'
import type { GameMap } from '../core'
import type { HostInfo } from '../shared/api'
import type { PlayerView } from '../shared/protocol'
import { crewOf, powersWith, roleFree, roleOf, type Role } from '../shared/roles'
import { crewLine, RoleSelect } from './Crew'
import { GameSetupPanel } from './GameSetup'
import { DEFAULT_DRAFT, draftToSetup, type SetupDraft } from './setupDraft'
import { powerName, safe, t, tr, useLang } from './i18n'
import type { MapView } from './mapData'
import { PowerIcon } from './PowerIcon'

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
  // Місце, яке ви займаєте чи займете: роль обирають до держави, а зміна ролі у своїй державі діє одразу
  const me = view.players.find((p) => p.id === view.you)
  const [wanted, setWanted] = useState<Role>('head')
  const role = (me && roleOf(me)) ?? wanted
  const leader = !!me?.leader
  const crew = (p: string) => crewOf(view.players, p).filter((x) => x.id !== view.you)
  const pickRole = (r: Role) => {
    setWanted(r)
    if (view.yourPower) window.net?.claim(view.yourPower, r)
  }
  const taken = new Map(view.players.flatMap((p) => (p.power ? [[p.power, crewLine(view.players, p.power)] as const] : [])))
  // Кожній державі з людьми потрібен хтось, хто здаватиме накази
  const led = powersWith(view.players, 'army')
  const leaderless = [...taken.keys()].filter((p) => !led.includes(p))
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
      <section className="card form-card room">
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
        {leader && <p>{t('room.leaderHint')}</p>}
        <h3>{leader ? t('game.powers') : t('room.pickPower')}</h3>
        {watching && <p className="hint">{t('room.spectatorHint')}</p>}
        {isHost && <label>{t('solo.level')}<select value={level} onChange={(e) => setLevel(e.target.value as BotLevel)}>
          <option value="easy">{t('solo.level.easy')}</option>
          <option value="medium">{t('solo.level.medium')}</option>
          <option value="hard">{t('solo.level.hard')}</option>
          <option value="veteran">{t('solo.level.veteran')}</option>
        </select></label>}
        {!watching && !leader && (
          <>
            <label>{t('room.role')}<RoleSelect role={role} crew={view.yourPower ? crew(view.yourPower) : []} onChange={pickRole} /></label>
            <p className="hint">{t(`role.can.${role}`)} {t('room.roleHint')}</p>
          </>
        )}
        <div className="powers">
          {map.powers.map((p) => {
            const holder = taken.get(p)
            const mine = view.yourPower === p
            const isBot = botPowers.has(p)
            return (
              <span key={p} className="row">
                <button className={mine ? 'power mine' : 'power'} disabled={isBot || watching || leader || (!mine && !roleFree(crew(p), role))} title={!leader && !isBot && !mine && !roleFree(crew(p), role) ? t('room.roleTaken') : undefined}
                  onClick={() => window.net?.claim(p, role)}>
                  <PowerIcon look={mapView.powers[p]} id={p} size={20} powers={mapView.powers} />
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
        {leaderless.length > 0 && <p className="error" role="alert">{t('room.leaderless', { powers: leaderless.map((p) => powerName(mapView.powers[p], p)).join(', ') })}</p>}
        <h3>{t('room.players')}</h3>
        {view.led && !leader && <p className="hint">{t('room.ledHint')}</p>}
        <ul className="log">
          {view.players.filter((p) => !p.spectator).map((p) => (
            <li key={p.id}>{p.name} {p.connected ? '' : t('room.offline')} {p.leader && `— ${t('room.leader')}`}{p.power ? `— ${powerName(mapView.powers[p.power], p.power)}, ${t(`role.${roleOf(p) as Role}`)}` : ''}</li>
          ))}
        </ul>
        {spectators.length > 0 && <p className="hint">{t('room.spectators', { n: spectators.length })}: {spectators.map((p) => safe(p.name)).join(', ')}</p>}
        <div className="row">
          {isHost
            ? <button className="primary" disabled={!ready || !checked.ok || clash || leaderless.length > 0} onClick={() => checked.ok && window.net?.start(checked.setup)}>{t('room.start')}</button>
            : <span className="hint">{t('room.waitHost')}</span>}
          <button className="ghost" onClick={onLeave}>{t('common.leave')}</button>
        </div>
      </section>
    </div>
  )
}
