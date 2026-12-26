import { useState, type KeyboardEvent, type ReactNode } from 'react'
import { t, useLang } from './i18n'
import { MapSelect } from './MapSelect'
import { stepTab } from './sideTabKeys'

export interface HostFields {
  led: boolean
  mapId: string
  label: string
  password: string
  relay: string
}

const TABS = ['mode', 'game', 'saves'] as const
type Tab = (typeof TABS)[number]

interface Props {
  fields: HostFields
  onChange: (patch: Partial<HostFields>) => void
  /** Список збережених ігор (вкладка «Збережені ігри») */
  saves: ReactNode
  /** Помилка й кнопки: кнопка «Створити» є лише на перших двох вкладках */
  footer: (canCreate: boolean) => ReactNode
}

/** Створення гри: вибір режиму, налаштування й збережені партії на окремих вкладках */
export function HostForm({ fields, onChange, saves, footer }: Props) {
  useLang()
  const [tab, setTab] = useState<Tab>('mode')
  const label = (x: Tab) => (x === 'saves' ? t('lobby.saves') : t(`lobby.tab.${x}`))
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const next = stepTab(TABS, tab, e.key)
    if (!next) return
    e.preventDefault()
    setTab(next)
    e.currentTarget.querySelector<HTMLElement>(`#lobby-tab-${next}`)?.focus()
  }
  const page = (id: Tab, content: ReactNode) => (
    <div id={`lobby-page-${id}`} className="lobby-page" role="tabpanel" aria-labelledby={`lobby-tab-${id}`} hidden={tab !== id}>{content}</div>
  )
  const mode = (led: boolean, name: string, note: string) => (
    <label className="mode-card">
      <input type="radio" name="game-mode" checked={fields.led === led} onChange={() => onChange({ led })} />
      <span><b>{name}</b><small>{note}</small></span>
    </label>
  )
  return (
    <>
      <div className="lobby-tabs" role="tablist" aria-label={t('lobby.tabs')} onKeyDown={onKeyDown}>
        {TABS.map((x) => (
          <button key={x} id={`lobby-tab-${x}`} type="button" role="tab" aria-selected={tab === x} aria-controls={`lobby-page-${x}`} tabIndex={tab === x ? 0 : -1} onClick={() => setTab(x)}>{label(x)}</button>
        ))}
      </div>
      {page('mode', (
        <div className="mode-cards" role="radiogroup" aria-label={t('lobby.tab.mode')}>
          {mode(false, t('lobby.mode.normal'), t('lobby.mode.normalNote'))}
          {mode(true, t('lobby.mode.led'), t('lobby.mode.ledNote'))}
        </div>
      ))}
      {page('game', (
        <>
          <label>{t('lobby.map')}<MapSelect value={fields.mapId} onChange={(mapId) => onChange({ mapId })} /></label>
          <label>{t('lobby.saveName')}<input value={fields.label} maxLength={60} placeholder={t('lobby.saveNamePlaceholder')} onChange={(e) => onChange({ label: e.target.value })} /></label>
          <label>{t('lobby.password')}<input value={fields.password} maxLength={64} onChange={(e) => onChange({ password: e.target.value })} /></label>
          <label>{t('lobby.relay')}<input value={fields.relay} maxLength={200} placeholder="wss://diplomatych-relay.….workers.dev" onChange={(e) => onChange({ relay: e.target.value })} /></label>
        </>
      ))}
      {page('saves', tab === 'saves' && saves)}
      {footer(tab !== 'saves')}
    </>
  )
}
