import { useState } from 'react'
import type { GameMap, PowerId } from '../core'
import type { PlayerInfo, PlayerView } from '../shared/protocol'
import { crewOf, isRole, ROLES, roleFree, roleOf, type Role } from '../shared/roles'
import { powerName, safe, t, tr, useLang } from './i18n'
import type { MapView } from './mapData'

export const roleName = (role: Role): string => t(`role.${role}`)

/** «Петро» або, коли людей кілька чи роль не глава, «Петро (маршал)» */
const member = (p: PlayerInfo, alone: boolean): string => {
  const role = roleOf(p)
  const name = safe(p.name)
  return role && !(alone && role === 'head') ? `${name} (${roleName(role)})` : name
}

/** Склад держави одним рядком, від старшої ролі. Порожній рядок, якщо людей немає */
export function crewLine(players: readonly PlayerInfo[], power: PowerId): string {
  const crew = crewOf(players, power)
  return crew.map((p) => member(p, crew.length === 1)).join(', ')
}

/** Вибір ролі: зайняті в `crew` ролі недоступні */
export function RoleSelect({ role, crew, onChange, label }: { role: Role; crew: readonly PlayerInfo[]; onChange: (r: Role) => void; label?: string }) {
  return (
    <select value={role} aria-label={label} onChange={(e) => isRole(e.target.value) && onChange(e.target.value)}>
      {ROLES.map((r) => <option key={r} value={r} disabled={r !== role && !roleFree(crew, r)}>{roleName(r)}</option>)}
    </select>
  )
}

/** Уряд вашої держави: хто яку роль має і що може ваша */
export function CrewCard({ view, power }: { view: PlayerView; power: PowerId }) {
  useLang()
  const crew = crewOf(view.players, power)
  const me = crew.find((p) => p.id === view.you)
  const role = me && roleOf(me)
  if (!role || (crew.length === 1 && role === 'head')) return null
  return (
    <section className="card">
      <h3>{t('crew.title')}</h3>
      <p className="hint">{t(`role.can.${role}`)}</p>
      <ul className="log">
        {crew.map((p) => <li key={p.id}>{roleName(roleOf(p) as Role)}: {p === me ? <b>{safe(p.name)}</b> : safe(p.name)}{!p.connected && ` ${t('room.offline')}`}</li>)}
      </ul>
    </section>
  )
}

/** Хост під час гри: дати людині роль у державі або зняти з неї */
export function SeatsCard({ view, map, mapView }: { view: PlayerView; map: GameMap; mapView: MapView }) {
  useLang()
  const people = view.players.filter((p) => !p.spectator)
  const [who, setWho] = useState('')
  const [power, setPower] = useState<PowerId | ''>('')
  const [role, setRole] = useState<Role>('citizen')
  const [error, setError] = useState('')
  const powers = map.powers.filter((p) => !view.state.eliminated.includes(p) && !view.bots.some((b) => b.power === p))
  const crew = power ? crewOf(view.players, power).filter((p) => p.id !== who) : []
  const pick = (id: string) => {
    const p = people.find((x) => x.id === id)
    setWho(id)
    setPower(p?.power ?? '')
    setRole((p && roleOf(p)) ?? 'citizen')
    setError('')
  }
  const apply = () => {
    void window.net?.setSeat(who, power || null, power ? role : undefined).then((r) => setError(r.ok ? '' : r.error))
  }
  return (
    <section className="card">
      <h3>{t('seats.title')}</h3>
      <p className="hint">{t('seats.hint')}</p>
      <label>{t('seats.player')} <select value={who} onChange={(e) => pick(e.target.value)}>
        <option value="">{t('seats.choose')}</option>
        {people.map((p) => {
          const r = roleOf(p)
          return <option key={p.id} value={p.id}>{safe(p.name)}{p.power && r ? ` (${powerName(mapView.powers[p.power], p.power)}, ${roleName(r)})` : ''}</option>
        })}
      </select></label>
      {who && (
        <>
          <label>{t('seats.power')} <select value={power} onChange={(e) => setPower(e.target.value)}>
            <option value="">{t('seats.none')}</option>
            {powers.map((p) => <option key={p} value={p}>{powerName(mapView.powers[p], p)}</option>)}
          </select></label>
          {power && <label>{t('seats.role')} <RoleSelect role={role} crew={crew} onChange={setRole} /></label>}
          <button className="small" disabled={!!power && !roleFree(crew, role)} onClick={apply}>{t('seats.apply')}</button>
        </>
      )}
      {error && <p className="error" role="alert">{tr(error)}</p>}
    </section>
  )
}
