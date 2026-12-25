import { useState } from 'react'
import type { GameMap, Unit } from '../core'
import { nodeName, t, tr, unitName, useLang, type Key } from './i18n'
import type { OrderWarning } from './orderCheck'
import { getSettings } from './settings'

interface Pending {
  warnings: OrderWarning[]
  run: () => void
}

/** Перевірка перед здачею: без попереджень дія йде одразу, з попередженнями показується діалог */
export function useSubmitGuard() {
  const [pending, setPending] = useState<Pending | null>(null)
  return {
    pending,
    guard: (warnings: OrderWarning[], run: () => void) => (warnings.length && getSettings().orderCheck ? setPending({ warnings, run }) : run()),
    close: () => setPending(null)
  }
}

interface Props {
  map: GameMap
  units: Unit[]
  warnings: OrderWarning[]
  /** Клік по рядку: вибрати юніт, щоб виправити його наказ */
  onSelect: (unit: string) => void
  onSubmit: () => void
  onClose: () => void
}

/** Діалог «Здати все одно / Виправити» зі списком попереджень */
export function CheckDialog({ map, units, warnings, onSelect, onSubmit, onClose }: Props) {
  useLang()
  const byId = new Map(units.map((u) => [u.id, u]))
  const name = (id?: string) => (id && byId.get(id) ? unitName(byId.get(id) as Unit) : '')
  const text = (w: OrderWarning) =>
    t(`check.${w.kind}` as Key, { unit: name(w.unit), other: name(w.other), at: w.at ? nodeName(map, w.at) : '', n: w.n ?? 0, reason: w.reason ? tr(w.reason) : '' })
  const first = warnings.find((w) => w.unit)?.unit
  return (
    <div className="modal-back" onClick={onClose} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="modal card" role="dialog" aria-modal="true" aria-label={t('check.title')} onClick={(e) => e.stopPropagation()}>
        <h2>{t('check.title')}</h2>
        <p className="menu-note">{t('check.intro')}</p>
        <ul className="check-list">
          {warnings.map((w, i) => (
            <li key={i}>
              {w.unit
                ? <button type="button" className="ghost check-item" onClick={() => { onSelect(w.unit as string); onClose() }}>{text(w)}</button>
                : <span className="check-item">{text(w)}</span>}
            </li>
          ))}
        </ul>
        <div className="row">
          <button className="primary" autoFocus onClick={() => { if (first) onSelect(first); onClose() }}>{t('check.fix')}</button>
          <button onClick={() => { onClose(); onSubmit() }}>{t('check.submitAnyway')}</button>
        </div>
      </div>
    </div>
  )
}
