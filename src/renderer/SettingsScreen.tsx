import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { UI_SCALES, uiScaleLabel, DEFAULT_UI_SCALE } from '../shared/uiScale'
import { setColourblind, setUiScale, useA11y } from './a11y'
import { playChime, setNotifyOs, setNotifySound, useAlertSettings } from './alerts'
import { HOTKEY_LABELS } from './hotkeys'
import { getStreamer, setStreamer, t, useLang, type Key } from './i18n'
import { LangSwitch } from './LangSwitch'
import { DEFAULT_SETTINGS, MOVE_SPEEDS, setSettings, useSettings } from './settings'
import type { Order } from '../core'

const TABS = ['screen', 'game', 'sound', 'access', 'keys'] as const
type Tab = (typeof TABS)[number]

/** Рядок налаштування: назва з поясненням ліворуч, керування праворуч */
function Option({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <div className="option">
      <div className="option-text"><span>{title}</span>{note && <small>{note}</small>}</div>
      {children}
    </div>
  )
}

/** Перемикач увімкнено / вимкнено */
function Toggle({ title, note, on, onChange }: { title: string; note?: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <Option title={title} note={note}>
      <Choice label={title} value={on} options={[[true, t('settings.on')], [false, t('settings.off')]]} onChange={onChange} />
    </Option>
  )
}

function Choice<T extends string | number | boolean>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map(([v, text]) => <button key={String(v)} type="button" className="small" aria-pressed={v === value} onClick={() => onChange(v)}>{text}</button>)}
    </div>
  )
}

function ScreenTab() {
  const s = useSettings()
  const { uiScale } = useA11y()
  return (
    <>
      {window.screenMode && <Toggle title={t('settings.fullscreen')} note={t('settings.fullscreen.note')} on={s.fullscreen} onChange={(fullscreen) => setSettings({ fullscreen })} />}
      <Option title={t('lang.label')}><LangSwitch full /></Option>
      <Option title={t('a11y.scale')}>
        <Choice label={t('a11y.scale')} value={uiScale} options={UI_SCALES.map((x) => [x, uiScaleLabel(x)] as const)} onChange={setUiScale} />
      </Option>
      <Option title={t('settings.moveSpeed')} note={t('settings.moveSpeed.note')}>
        <Choice label={t('settings.moveSpeed')} value={s.moveSpeed} options={MOVE_SPEEDS.map((x) => [x, t(`settings.moveSpeed.${x}`)] as const)} onChange={(moveSpeed) => setSettings({ moveSpeed })} />
      </Option>
      <Toggle title={t('settings.idleUnits')} note={t('settings.idleUnits.note')} on={s.idleUnits} onChange={(idleUnits) => setSettings({ idleUnits })} />
      <Toggle title={t('settings.tooltips')} note={t('settings.tooltips.note')} on={s.tooltips} onChange={(tooltips) => setSettings({ tooltips })} />
      <Toggle title={t('settings.legend')} note={t('settings.legend.note')} on={s.legend} onChange={(legend) => setSettings({ legend })} />
    </>
  )
}

function GameTab({ inMatch }: { inMatch: boolean }) {
  const s = useSettings()
  const [name, setName] = useState(() => localStorage.getItem('player-name') ?? '')
  return (
    <>
      {!inMatch && (
        <Option title={t('lobby.name')} note={t('settings.name.note')}>
          <input aria-label={t('lobby.name')} value={name} maxLength={32} onChange={(e) => { setName(e.target.value); localStorage.setItem('player-name', e.target.value.trim()) }} />
        </Option>
      )}
      <Toggle title={t('settings.orderCheck')} note={t('settings.orderCheck.note')} on={s.orderCheck} onChange={(orderCheck) => setSettings({ orderCheck })} />
      <Toggle title={t('settings.autoSummary')} note={t('settings.autoSummary.note')} on={s.autoSummary} onChange={(autoSummary) => setSettings({ autoSummary })} />
      <Toggle title={t('settings.chatOpen')} note={t('settings.chatOpen.note')} on={s.chatOpen} onChange={(chatOpen) => setSettings({ chatOpen })} />
    </>
  )
}

function SoundTab() {
  const s = useSettings()
  const alerts = useAlertSettings()
  return (
    <>
      <Option title={t('settings.volume')}>
        <input type="range" min={0} max={100} step={5} value={s.volume} aria-label={t('settings.volume')} onChange={(e) => setSettings({ volume: Number(e.target.value) })} />
        <output>{s.volume} %</output>
        <button type="button" className="small" disabled={s.volume === 0} onClick={playChime}>{t('settings.volume.test')}</button>
      </Option>
      <Toggle title={t('notify.sound')} note={t('notify.soundNote')} on={alerts.sound} onChange={setNotifySound} />
      <Toggle title={t('notify.os')} note={t('notify.note')} on={alerts.os} onChange={setNotifyOs} />
    </>
  )
}

function AccessTab() {
  const { colourblind } = useA11y()
  return (
    <>
      <Toggle title={t('a11y.colourblind')} note={t('a11y.colourblind.note')} on={colourblind} onChange={setColourblind} />
      <Toggle title={t('streamer.title')} note={t('streamer.note')} on={getStreamer()} onChange={setStreamer} />
    </>
  )
}

/** Перелік клавіш: ті самі, що в hotkeys.ts і на карті */
function KeysTab() {
  const orders = Object.entries(HOTKEY_LABELS) as [Order['type'], string][]
  const rows: [string, string][] = [
    ...orders.map(([k, label]): [string, string] => [t(`order.type.${k}`), label]),
    [t('settings.key.next'), 'Tab'],
    [t('settings.key.prev'), 'Shift + Tab'],
    [t('settings.key.cancel'), 'Esc'],
    [t('settings.key.submit'), 'Ctrl + Enter'],
    [t('settings.key.pan'), t('settings.key.arrows')],
    [t('map.zoom'), '+  −  0'],
    ...(window.screenMode ? [[t('settings.fullscreen'), 'F11'] as [string, string]] : [])
  ]
  return <dl className="keys">{rows.map(([what, key]) => <div key={what}><dt>{what}</dt><dd><kbd>{key}</kbd></dd></div>)}</dl>
}

function resetAll(): void {
  setSettings(DEFAULT_SETTINGS)
  setUiScale(DEFAULT_UI_SCALE)
  setColourblind(false)
  setStreamer(false)
  setNotifyOs(true)
  setNotifySound(true)
}

/** Екран «Налаштування»: з головного меню й з меню партії. Усе діє одразу, кнопки «Зберегти» немає */
export function SettingsPanel({ inMatch = false, onBack }: { inMatch?: boolean; onBack: () => void }) {
  useLang()
  const [tab, setTab] = useState<Tab>('screen')
  const tabs = useRef<HTMLDivElement>(null)
  const onKey = (e: KeyboardEvent) => {
    const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]
    if (!d) return
    e.preventDefault()
    const next = (TABS.indexOf(tab) + d + TABS.length) % TABS.length
    setTab(TABS[next]!)
    tabs.current?.querySelectorAll('button')[next]?.focus()
  }
  return (
    <section className="card settings" aria-label={t('settings.title')}>
      <h2>{t('settings.title')}</h2>
      <div className="settings-body">
        <div className="settings-tabs" role="tablist" aria-orientation="vertical" ref={tabs} onKeyDown={onKey}>
          {TABS.map((x) => (
            <button key={x} type="button" role="tab" id={`tab-${x}`} aria-selected={x === tab} aria-controls="settings-page" tabIndex={x === tab ? 0 : -1} onClick={() => setTab(x)}>
              {t(`settings.tab.${x}` as Key)}
            </button>
          ))}
        </div>
        <div className="settings-page" role="tabpanel" id="settings-page" aria-labelledby={`tab-${tab}`}>
          {tab === 'screen' && <ScreenTab />}
          {tab === 'game' && <GameTab inMatch={inMatch} />}
          {tab === 'sound' && <SoundTab />}
          {tab === 'access' && <AccessTab />}
          {tab === 'keys' && <KeysTab />}
        </div>
      </div>
      <div className="row settings-foot">
        <button type="button" onClick={onBack}>{t('common.back')}</button>
        <button type="button" className="ghost" onClick={() => { if (window.confirm(t('settings.resetConfirm'))) resetAll() }}>{t('settings.reset')}</button>
      </div>
    </section>
  )
}
