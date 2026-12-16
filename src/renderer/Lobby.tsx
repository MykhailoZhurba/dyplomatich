import { useState } from 'react'
import type { HostInfo } from '../shared/api'
import { DEFAULT_RELAY } from '../shared/relayDefault'
import { getLang, t, tr, useLang } from './i18n'
import { DEFAULT_MAP_ID } from './mapData'
import { MapSelect } from './MapSelect'
import { SavedGames } from './SavedGames'

interface Props {
  mode: 'host' | 'join'
  onBack: () => void
  onHosted: (info: HostInfo) => void
  onJoined: (gameKey?: string) => void
}

/** Екран створення гри чи приєднання за кодом запрошення */
export function Lobby({ mode, onBack, onHosted, onJoined }: Props) {
  useLang()
  const [name, setName] = useState(() => localStorage.getItem('player-name') ?? '')
  const [invite, setInvite] = useState('')
  const [password, setPassword] = useState('')
  const [relay, setRelay] = useState(() => localStorage.getItem('relay-url') ?? DEFAULT_RELAY)
  const [mapId, setMapId] = useState(DEFAULT_MAP_ID)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [label, setLabel] = useState('')
  const [spectate, setSpectate] = useState(false)

  const go = async (resumeId?: string) => {
    const net = window.net
    if (!net) return setError(t('lobby.noNet'))
    if (!name.trim()) return setError(t('lobby.needName'))
    localStorage.setItem('player-name', name.trim())
    setBusy(true)
    setError('')
    if (resumeId) {
      const r = await net.resume({ name: name.trim(), id: resumeId })
      setBusy(false)
      if (r.ok) onHosted(r)
      else setError(tr(r.error))
    } else if (mode === 'host') {
      localStorage.setItem('relay-url', relay.trim())
      const r = await net.host({ name: name.trim(), password: password || undefined, relay: relay.trim() || undefined, mapId, lang: getLang(), label: label.trim() || undefined })
      setBusy(false)
      if (r.ok) onHosted(r)
      else setError(tr(r.error))
    } else {
      const r = await net.join({ invite: invite.trim(), name: name.trim(), ...(spectate ? { spectate: true } : {}) })
      setBusy(false)
      if (r.ok) onJoined(r.gameKey)
      else setError(tr(r.error))
    }
  }

  return (
    <div className="menu">
      <section className="card form-card">
        <h2>{mode === 'host' ? t('lobby.hostTitle') : t('lobby.joinTitle')}</h2>
        <label>{t('lobby.name')}<input value={name} maxLength={32} onChange={(e) => setName(e.target.value)} /></label>
        {mode === 'host' && (
          <label>{t('lobby.map')}<MapSelect value={mapId} onChange={setMapId} /></label>
        )}
        {mode === 'host' ? (
          <>
            <label>{t('lobby.saveName')}<input value={label} maxLength={60} placeholder={t('lobby.saveNamePlaceholder')} onChange={(e) => setLabel(e.target.value)} /></label>
            <label>{t('lobby.password')}<input value={password} maxLength={64} onChange={(e) => setPassword(e.target.value)} /></label>
            <label>{t('lobby.relay')}<input value={relay} maxLength={200} placeholder="wss://diplomatych-relay.….workers.dev" onChange={(e) => setRelay(e.target.value)} /></label>
          </>
        ) : (
          <>
            <label>{t('lobby.invite')}<input value={invite} placeholder={t('lobby.invitePlaceholder')} onChange={(e) => setInvite(e.target.value)} /></label>
            <label className="check"><input type="checkbox" checked={spectate} onChange={(e) => setSpectate(e.target.checked)} /> {t('lobby.spectate')}</label>
          </>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="row">
          <button className="primary" disabled={busy} onClick={() => void go()}>{busy ? t('lobby.wait') : mode === 'host' ? t('lobby.create') : t('lobby.join')}</button>
          <button className="ghost" disabled={busy} onClick={onBack}>{t('common.back')}</button>
        </div>
        {mode === 'host' && <SavedGames disabled={busy} onResume={(id) => void go(id)} onError={setError} />}
      </section>
    </div>
  )
}
