import { useState } from 'react'
import { provinceName, t, useLang } from '../i18n'
import { addCoast, coastNeighbors, listCoasts, removeCoast, renameCoast, setCoastName, suggestSuffix, toggleCoastEdge } from './coastEdit'
import { MAP_LIMITS } from '../../shared/mapCheck'
import type { EditorDoc } from './mapEdit'
import { ICON } from '../icon'
import { X } from 'lucide-react'

/** Стан режиму берегів: чернетки берегів без ребер, активний берег вибраної провінції, провінція, берег якої обирають ціллю */
export interface CoastUi { drafts: Record<string, string[]>; active: string | null; target: string | null }
export const EMPTY_COAST_UI: CoastUi = { drafts: {}, active: null, target: null }

/** Береги провінції: ті, що є в даних, і чернетки (берег без ребер у даних не існує) */
export const coastsShown = (doc: EditorDoc, ui: CoastUi, id: string): string[] =>
  [...new Set([...listCoasts(doc, id), ...(ui.drafts[id] ?? [])])].sort()

interface Props {
  doc: EditorDoc
  id: string
  ui: CoastUi
  onUi: (ui: CoastUi) => void
  onSet: (doc: EditorDoc) => void
  /** Ціль ребра активного берега вибрано (берег провінції `ui.target`) */
  onTarget: (node: string) => void
}

const nodeName = (doc: EditorDoc, n: string) => {
  const [prov, coast] = n.split('/')
  const p = doc.map.provinces.find((x) => x.id === prov)
  return `${p ? provinceName(p) : prov}${coast ? ` (${coast})` : ''}`
}

/** Береги провінції в режимі «Сусіди»: розділення, перейменування, видалення, ребра берегів */
export function CoastPanel({ doc, id, ui, onUi, onSet, onTarget }: Props) {
  useLang()
  const [suffix, setSuffix] = useState('')
  const [rename, setRename] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const prov = doc.map.provinces.find((p) => p.id === id)
  if (!prov || prov.type !== 'coast') return null
  const coasts = coastsShown(doc, ui, id)
  const drafts = ui.drafts[id] ?? []
  const setDrafts = (list: string[]) => ({ ...ui.drafts, [id]: list })
  const shownSuffix = suffix || suggestSuffix(doc, id, drafts)

  const add = () => {
    const r = addCoast(doc, id, shownSuffix, drafts)
    if (!r.ok) return setError(r.error)
    setError('')
    setSuffix('')
    onUi({ ...ui, drafts: setDrafts([...drafts, shownSuffix]), active: shownSuffix })
    onSet(r.doc)
  }
  const remove = (c: string) => {
    const keepActive = ui.active === c ? null : ui.active
    const r = listCoasts(doc, id).includes(c) ? removeCoast(doc, id, c) : { ok: true as const, doc }
    if (!r.ok) return setError(r.error)
    setError('')
    onUi({ ...ui, drafts: setDrafts(drafts.filter((d) => d !== c)), active: keepActive })
    onSet(r.doc)
  }
  const doRename = (c: string) => {
    const to = rename[c] ?? c
    const r = renameCoast(doc, id, c, to)
    if (!r.ok) return setError(r.error)
    setError('')
    setRename({ ...rename, [c]: to })
    onUi({ ...ui, drafts: setDrafts(drafts.map((d) => (d === c ? to : d))), active: ui.active === c ? to : ui.active })
    onSet(r.doc)
  }
  const removeEdge = (c: string, n: string) => {
    const r = toggleCoastEdge(doc, id, c, n)
    if (r.ok) onSet(r.doc)
  }

  return (
    <>
      <h4>{t('ed.coasts')}</h4>
      {coasts.length > 0 && ui.active && <p className="hint">{t('ed.coastActive', { coast: ui.active })}</p>}
      <ul className="coast-list">
        {coasts.map((c) => {
          const nb = coastNeighbors(doc, id, c)
          const isDraftOnly = !listCoasts(doc, id).includes(c)
          return (
            <li key={c} data-coast={c}>
              <div className="row">
                <button type="button" className={`small${ui.active === c ? '' : ' ghost'}`} aria-pressed={ui.active === c}
                  onClick={() => onUi({ ...ui, active: ui.active === c ? null : c, target: null })}>{c}</button>
                <input type="text" className="coast-suffix" aria-label={`${t('ed.coastSuffix')} ${c}`} maxLength={4} value={rename[c] ?? c} onChange={(e) => setRename({ ...rename, [c]: e.target.value })} />
                <button type="button" className="small ghost" disabled={isDraftOnly || (rename[c] ?? c) === c} onClick={() => doRename(c)}>{t('ed.coastRename')}</button>
                <button type="button" className="small ghost" aria-label={`${t('ed.coastDelete')} ${c}`} onClick={() => remove(c)}>{t('ed.coastDelete')}</button>
              </div>
              {!isDraftOnly && (
                <div className="row coast-names">
                  {([['name', 'ed.coastNameUk'], ['nameEn', 'ed.coastNameEn']] as const).map(([field, label]) => {
                    const value = prov.coastNames?.[c]?.[field] ?? ''
                    const commit = (v: string) => {
                      const cur = prov.coastNames?.[c]
                      const next = { name: cur?.name ?? '', nameEn: cur?.nameEn ?? '', [field]: v }
                      if (v !== value) onSet(setCoastName(doc, id, c, next.name, next.nameEn))
                    }
                    return (
                      <input key={`${field}:${value}`} type="text" aria-label={`${t(label)} ${c}`} placeholder={t(label)}
                        maxLength={MAP_LIMITS.nameLength} defaultValue={value}
                        onBlur={(e) => commit(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
                    )
                  })}
                </div>
              )}
              {nb.length === 0 ? <span className="hint">{t('ed.coastNoEdges')}</span> : (
                <ul>{nb.map((n) => (
                  <li key={n}>{nodeName(doc, n)}{' '}
                    <button type="button" className="small ghost" aria-label={`${t('ed.coastRemoveEdge')} ${c} ${n}`} onClick={() => removeEdge(c, n)}><X {...ICON} /></button>
                  </li>
                ))}</ul>
              )}
            </li>
          )
        })}
      </ul>
      {ui.target && (
        <div className="row" data-coast-target={ui.target}>
          <span>{t('ed.coastPickTarget', { name: nodeName(doc, ui.target) })}</span>
          {listCoasts(doc, ui.target).map((c) => (
            <button key={c} type="button" className="small" onClick={() => onTarget(`${ui.target}/${c}`)}>{c}</button>
          ))}
        </div>
      )}
      <form className="row" onSubmit={(e) => { e.preventDefault(); add() }}>
        <input type="text" aria-label={t('ed.coastSuffix')} title={t('ed.coastSuffixHint')} maxLength={4} value={shownSuffix} onChange={(e) => setSuffix(e.target.value.toLowerCase())} />
        <button type="submit" className="small">{coasts.length === 0 ? t('ed.coastSplit') : t('ed.coastAdd')}</button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
    </>
  )
}
