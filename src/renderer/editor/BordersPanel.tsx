import { useState } from 'react'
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
  const [newId, setNewId] = useState('')
  const [newName, setNewName] = useState('')
  const [error, setError] = useState('')
  const p = doc.map.provinces.find((x) => x.id === id)
  if (!p) return null
  const ready = cutPicks?.length === 2
  const create = () => {
    const [a, b] = cutPicks!
    const r = a!.ring === b!.ring ? splitProvince(doc, id, a!.ring, a!.i, b!.i, newId.trim(), newName) : { ok: false as const, error: 'Вершини мають бути на одному контурі' }
    if (!r.ok) return setError(r.error)
    setError('')
    setNewId('')
    setNewName('')
    onDone(r.doc)
  }
  return (
    <section className="card">
      <h3>Межі: {p.name}</h3>
      <p className="hint">Перетягніть білу вершину: спільна межа сусідніх провінцій рухається разом.</p>
      {!cutPicks && !merging && (
        <div className="row">
          <button onClick={onStartCut}>Розрізати…</button>
          <button onClick={onStartMerge}>Злити з…</button>
        </div>
      )}
      {merging && (
        <div className="form-col">
          <p>Клікніть на карті сусідню провінцію, яку злити в «{p.name}».</p>
          <button className="ghost" onClick={onCancelMerge}>Скасувати злиття</button>
        </div>
      )}
      {mergeError && <p className="error">{mergeError}</p>}
      {cutPicks && (
        <div className="form-col">
          <p>{ready ? 'Вершини обрано. Вкажіть id та назву нової частини.' : `Оберіть на карті дві вершини розрізу (${cutPicks.length}/2).`}</p>
          {ready && (
            <>
              <TextField label="Id нової провінції" value={newId} placeholder="латиницею, напр. north_x" onChange={setNewId} />
              <TextField label="Назва" value={newName} onChange={setNewName} />
              <button className="primary" onClick={create}>Створити</button>
            </>
          )}
          {error && <p className="error">{error}</p>}
          <button className="ghost" onClick={onCancelCut}>Скасувати розріз</button>
        </div>
      )}
    </section>
  )
}
