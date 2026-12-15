import { useEffect, useState } from 'react'
import type { HostInfo, SavedGameInfo } from '../shared/api'
import { isNameAllowed } from '../shared/banwords'
import { DEFAULT_RELAY } from '../shared/relayDefault'
import { getLang, mapTitle, t, tr, useLang } from './i18n'
import { DEFAULT_MAP_ID, MAPS } from './mapData'

interface Props {
  mode: 'host' | 'join'
  onBack: () => void
  onHosted: (info: HostInfo) => void
  onJoined: () => void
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
  const [saved, setSaved] = useState<SavedGameInfo | null>(null)

  useEffect(() => {
    if (mode === 'host') void window.net?.savedGame().then((g) => setSaved(g && !g.over ? g : null))
  }, [mode])

  const go = async (resume = false) => {
    const net = window.net
    if (!net) return setError(t('lobby.noNet'))
    if (!name.trim()) return setError(t('lobby.needName'))
    if (!isNameAllowed(name)) return setError(t('lobby.badName'))
    localStorage.setItem('player-name', name.trim())
    setBusy(true)
    setError('')
    if (resume) {
      const r = await net.resume({ name: name.trim() })
      setBusy(false)
      if (r.ok) onHosted(r)
      else setError(tr(r.error))
    } else if (mode === 'host') {
      localStorage.setItem('relay-url', relay.trim())
      const r = await net.host({ name: name.trim(), password: password || undefined, relay: relay.trim() || undefined, mapId, lang: getLang() })
      setBusy(false)
      if (r.ok) onHosted(r)
      else setError(tr(r.error))
    } else {
      const r = await net.join({ invite: invite.trim(), name: name.trim() })
      setBusy(false)
      if (r.ok) onJoined()
      else setError(tr(r.error))
    }
  }

  return (
    <div className="menu">
      <section className="card form-card">
        <h2>{mode === 'host' ? t('lobby.hostTitle') : t('lobby.joinTitle')}</h2>
        <label>{t('lobby.name')}<input value={name} maxLength={32} onChange={(e) => setName(e.target.value)} /></label>
        {mode === 'host' && (
          <label>{t('lobby.map')}<select value={mapId} onChange={(e) => setMapId(e.target.value)}>
            {Object.keys(MAPS).map((id) => <option key={id} value={id}>{mapTitle(id)}</option>)}
          </select></label>
        )}
        {mode === 'host' ? (
          <>
            <label>{t('lobby.password')}<input value={password} maxLength={64} onChange={(e) => setPassword(e.target.value)} /></label>
            <label>{t('lobby.relay')}<input value={relay} maxLength={200} placeholder="wss://diplomatych-relay.….workers.dev" onChange={(e) => setRelay(e.target.value)} /></label>
          </>
        ) : (
          <label>{t('lobby.invite')}<input value={invite} placeholder={t('lobby.invitePlaceholder')} onChange={(e) => setInvite(e.target.value)} /></label>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        {saved && (
          <div className="resume">
            <button disabled={busy} onClick={() => go(true)}>{t('lobby.resume')}</button>
            <p className="hint">{t('lobby.resumeInfo', { map: mapTitle(saved.mapId), turn: saved.turn, date: new Date(saved.savedAt).toLocaleString(getLang() === 'en' ? 'en-GB' : 'uk-UA') })}</p>
          </div>
        )}
        <div className="row">
          <button className="primary" disabled={busy} onClick={() => go()}>{busy ? t('lobby.wait') : mode === 'host' ? t('lobby.create') : t('lobby.join')}</button>
          <button className="ghost" disabled={busy} onClick={onBack}>{t('common.back')}</button>
        </div>
      </section>
    </div>
  )
}
