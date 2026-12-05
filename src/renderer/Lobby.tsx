import { useState } from 'react'
import type { HostInfo } from '../shared/api'
import { DEFAULT_RELAY } from '../shared/relayDefault'
import { DEFAULT_MAP_ID, MAPS } from './mapData'

interface Props {
  mode: 'host' | 'join'
  onBack: () => void
  onHosted: (info: HostInfo) => void
  onJoined: () => void
}

/** Екран створення гри чи приєднання за кодом запрошення */
export function Lobby({ mode, onBack, onHosted, onJoined }: Props) {
  const [name, setName] = useState(() => localStorage.getItem('player-name') ?? '')
  const [invite, setInvite] = useState('')
  const [password, setPassword] = useState('')
  const [relay, setRelay] = useState(() => localStorage.getItem('relay-url') ?? DEFAULT_RELAY)
  const [mapId, setMapId] = useState(DEFAULT_MAP_ID)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const go = async () => {
    const net = window.net
    if (!net) return setError('Мережа недоступна в цьому режимі. Запустіть застосунок через Electron.')
    if (!name.trim()) return setError('Вкажіть ім’я')
    localStorage.setItem('player-name', name.trim())
    setBusy(true)
    setError('')
    if (mode === 'host') {
      localStorage.setItem('relay-url', relay.trim())
      const r = await net.host({ name: name.trim(), password: password || undefined, relay: relay.trim() || undefined, mapId })
      setBusy(false)
      if (r.ok) onHosted(r)
      else setError(r.error)
    } else {
      const r = await net.join({ invite: invite.trim(), name: name.trim() })
      setBusy(false)
      if (r.ok) onJoined()
      else setError(r.error)
    }
  }

  return (
    <div className="menu">
      <section className="card form-card">
        <h2>{mode === 'host' ? 'Створити гру' : 'Приєднатися до гри'}</h2>
        <label>Ваше ім’я<input value={name} maxLength={32} onChange={(e) => setName(e.target.value)} /></label>
        {mode === 'host' && (
          <label>Карта<select value={mapId} onChange={(e) => setMapId(e.target.value)}>
            {Object.entries(MAPS).map(([id, m]) => <option key={id} value={id}>{m.title}</option>)}
          </select></label>
        )}
        {mode === 'host' ? (
          <>
            <label>Пароль гри (необов’язково, інакше буде створений сам)<input value={password} maxLength={64} onChange={(e) => setPassword(e.target.value)} /></label>
            <label>Реле (необов’язково): так гравці з’єднуються без відкриття портів<input value={relay} maxLength={200} placeholder="wss://diplomatych-relay.….workers.dev" onChange={(e) => setRelay(e.target.value)} /></label>
          </>
        ) : (
          <label>Код запрошення від хоста<input value={invite} placeholder="DYP1-… або DYP2-…" onChange={(e) => setInvite(e.target.value)} /></label>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="row">
          <button className="primary" disabled={busy} onClick={go}>{busy ? 'Зачекайте…' : mode === 'host' ? 'Створити' : 'Приєднатися'}</button>
          <button className="ghost" disabled={busy} onClick={onBack}>Назад</button>
        </div>
      </section>
    </div>
  )
}
