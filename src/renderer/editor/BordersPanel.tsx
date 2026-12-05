import { useState } from 'react'
import { provinceName, t, useLang } from '../i18n'
import { splitProvince, type EditorDoc } from './mapEdit'
import { TextField } from './fields'
import type { VertexPick } from './EditorCanvas'

interface Props {
  doc: EditorDoc
  id: string
  cutPicks: VertexPick[] | null
  merging: boolean
  mergeError: string
  onStartMerge: () => void
  onCancelMerge: () => void
  onStartCut: () => void
  onCancelCut: () => void
  onDone: (doc: EditorDoc) => void
}

/** Режим «Межі»: перетягування вершин на карті та розрізання провінції між двома вершинами */
export function BordersPanel({ doc, id, cutPicks, merging, mergeError, onStartMerge, onCancelMerge, onStartCut, onCancelCut, onDone }: Props) {
  useLang()
  const [newId, setNewId] = useState('')
  const [newName, setNewName] = useState('')
  const [newNameEn, setNewNameEn] = useState('')
  const [error, setError] = useState('')
  const p = doc.map.provinces.find((x) => x.id === id)
  if (!p) return null
  const ready = cutPicks?.length === 2
  const create = () => {
    const [a, b] = cutPicks!
    const r = a!.ring === b!.ring ? splitProvince(doc, id, a!.ring, a!.i, b!.i, newId.trim(), newName, newNameEn) : { ok: false as const, error: t('ed.err.sameRing') }
    if (!r.ok) return setError(r.error)
    setError('')
    setNewId('')
    setNewName('')
    setNewNameEn('')
    onDone(r.doc)
  }
  return (
    <section className="card">
      <h3>{t('ed.borders')} {provinceName(p)}</h3>
      <p className="hint">{t('ed.bordersHint')}</p>
      {!cutPicks && !merging && (
        <div className="row">
          <button onClick={onStartCut}>{t('ed.cut')}</button>
          <button onClick={onStartMerge}>{t('ed.merge')}</button>
        </div>
      )}
      {merging && (
        <div className="form-col">
          <p>{t('ed.mergeHint', { name: provinceName(p) })}</p>
          <button className="ghost" onClick={onCancelMerge}>{t('ed.cancelMerge')}</button>
        </div>
      )}
      {mergeError && <p className="error">{mergeError}</p>}
      {cutPicks && (
        <div className="form-col">
          <p>{ready ? t('ed.cutReady') : t('ed.cutPick', { n: cutPicks.length })}</p>
          {ready && (
            <>
              <TextField label={t('ed.newId')} value={newId} placeholder={t('ed.newIdPlaceholder')} onChange={setNewId} />
              <TextField label={t('ed.name')} value={newName} onChange={setNewName} />
              <TextField label={t('ed.nameEn')} value={newNameEn} onChange={setNewNameEn} />
              <button className="primary" onClick={create}>{t('ed.createPart')}</button>
            </>
          )}
          {error && <p className="error">{error}</p>}
          <button className="ghost" onClick={onCancelCut}>{t('ed.cancelCut')}</button>
        </div>
      )}
    </section>
  )
}
