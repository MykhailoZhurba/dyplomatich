import { useState } from 'react'
import { powerName, t, useLang } from '../i18n'
import { TextField } from './fields'
import type { EditorDoc } from './mapEdit'
import { addPower, freePowerColor, powerStats, removePower, setPower } from './powerEdit'

interface Props {
  doc: EditorDoc
  onLive: (doc: EditorDoc) => void
  onSet: (doc: EditorDoc) => void
  onSettle: () => void
}

/** Режим «Держави»: список із назвою, кольором і кількістю рідних ТЦК та юнітів; додавання й видалення */
export function PowersPanel({ doc, onLive, onSet, onSettle }: Props) {
  useLang()
  const [name, setName] = useState('')
  const [nameEn, setNameEn] = useState('')
  const [color, setColor] = useState<string | null>(null) // null: автоколір, який ще не зайнятий
  const [error, setError] = useState('')
  const [deleting, setDeleting] = useState<string | null>(null)
  const shownColor = color ?? freePowerColor(doc)

  const add = () => {
    const r = addPower(doc, { name, nameEn, color: shownColor })
    if (!r.ok) return setError(r.error)
    setError('')
    setName('')
    setNameEn('')
    setColor(null)
    onSet(r.doc)
  }
  const remove = (id: string) => {
    const r = removePower(doc, id)
    setDeleting(null)
    if (!r.ok) return setError(r.error)
    setError('')
    onSet(r.doc)
  }

  return (
    <section className="card">
      <h3>{t('ed.pw.title')}</h3>
      <ul className="coast-list">
        {doc.map.powers.map((id) => {
          const look = doc.view.powers[id]
          const st = powerStats(doc, id)
          return (
            <li key={id} data-power={id}>
              <div className="form-col">
                <div className="row">
                  <input type="color" aria-label={`${t('ed.pw.color')} ${id}`} value={look?.color ?? '#888888'} onChange={(e) => onLive(setPower(doc, id, { color: e.target.value }))} onBlur={onSettle} />
                  <b>{powerName(look, id)}</b> <small className="muted">({id})</small>
                </div>
                <TextField label={`${t('ed.name')} ${id}`} value={look?.name ?? ''} onChange={(v) => onLive(setPower(doc, id, { name: v }))} onSettle={onSettle} />
                <TextField label={`${t('ed.nameEn')} ${id}`} value={look?.nameEn ?? ''} onChange={(v) => onLive(setPower(doc, id, { nameEn: v }))} onSettle={onSettle} />
                <p className="hint">{t('ed.pw.stats', { sc: st.centers, units: st.units })}</p>
                {deleting === id ? (
                  <div className="row">
                    <span>{t('ed.pw.confirm', { name: powerName(look, id) })}</span>
                    <button type="button" className="small" onClick={() => remove(id)}>{t('ed.pw.confirmYes')}</button>
                    <button type="button" className="small ghost" onClick={() => setDeleting(null)}>{t('common.back')}</button>
                  </div>
                ) : (
                  <button type="button" className="small ghost" aria-label={`${t('ed.pw.delete')} ${id}`} onClick={() => setDeleting(id)}>{t('ed.pw.delete')}</button>
                )}
              </div>
            </li>
          )
        })}
      </ul>
      <h3>{t('ed.pw.newTitle')}</h3>
      <form className="form-col" onSubmit={(e) => { e.preventDefault(); add() }}>
        <TextField label={t('ed.name')} value={name} onChange={setName} />
        <TextField label={t('ed.nameEn')} value={nameEn} onChange={setNameEn} />
        <label>{t('ed.pw.color')} <input type="color" aria-label={t('ed.pw.color')} value={shownColor} onChange={(e) => setColor(e.target.value)} /></label>
        <button type="submit">{t('ed.pw.add')}</button>
        {error && <p className="error" role="alert">{error}</p>}
        <p className="hint">{t('ed.pw.hint')}</p>
      </form>
    </section>
  )
}
