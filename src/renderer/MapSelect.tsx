import { useState } from 'react'
import { DEFAULT_MAP_ID, MAPS } from './mapData'
import { isCustomMapId } from '../shared/customMap'
import { mapTitle, t, useLang } from './i18n'
import { addErrorText, hasMapLibrary, importMap, mapLabel, removeMap, useCustomMaps } from './mapRegistry'

interface Props {
  value: string
  onChange: (id: string) => void
  ariaLabel?: string
  /** Лише вбудовані карти (мережева гра приймає власні з PR 2) */
  builtinOnly?: boolean
}

const IMPORT = '__import__'

/** Вибір карти: вбудовані, «Мої карти», «Додати карту з файлу…» і видалення вибраної власної карти (з підтвердженням) */
export function MapSelect({ value, onChange, ariaLabel, builtinOnly }: Props) {
  useLang()
  const custom = useCustomMaps()
  const [error, setError] = useState('')
  const [confirming, setConfirming] = useState(false)
  const library = hasMapLibrary() && !builtinOnly
  const extra = library && isCustomMapId(value) && !custom.some((m) => m.id === value) // карта зі збереженої партії
  const pick = async (id: string) => {
    setError('')
    setConfirming(false)
    if (id !== IMPORT) return onChange(id)
    const r = await importMap()
    if (!r.ok) setError(addErrorText(r))
    else if (r.id) onChange(r.id)
  }
  const remove = async () => {
    setConfirming(false)
    await removeMap(value)
    onChange(DEFAULT_MAP_ID)
  }
  return (
    <>
      <select value={value} onChange={(e) => void pick(e.target.value)} aria-label={ariaLabel}>
        {Object.keys(MAPS).map((id) => <option key={id} value={id}>{mapTitle(id)}</option>)}
        {library && (custom.length > 0 || extra) && (
          <optgroup label={t('maps.mine')}>
            {extra && <option value={value}>{mapLabel(value)}</option>}
            {custom.map((m) => <option key={m.id} value={m.id}>{m.title}</option>)}
          </optgroup>
        )}
        {library && <option value={IMPORT}>{t('maps.add')}</option>}
      </select>
      {library && custom.some((m) => m.id === value) && !confirming && (
        <button type="button" className="small ghost danger" onClick={() => setConfirming(true)}>{t('maps.delete')}</button>
      )}
      {confirming && (
        <span className="row" role="alertdialog" aria-label={t('maps.delete')}>
          <span>{t('maps.deleteConfirm', { title: mapLabel(value) })}</span>
          <button type="button" className="small danger" onClick={() => void remove()}>{t('maps.deleteYes')}</button>
          <button type="button" className="small ghost" onClick={() => setConfirming(false)}>{t('common.back')}</button>
        </span>
      )}
      {error && <span className="error" role="alert">{error}</span>}
    </>
  )
}
