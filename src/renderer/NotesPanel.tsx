import { useEffect, useRef, useState } from 'react'
import type { GameMap } from '../core'
import { provinceName, safe, t, useLang } from './i18n'
import { canAddNote, MAX_NOTE_LEN, MAX_NOTES, removeNote, setNote, type Note } from './notes'
import { ICON } from './icon'
import { MapPin } from 'lucide-react'

/** Стан міток гравця: список, режим «Мітка» і провінція, чию мітку зараз змінюють. Зберігає той, хто викликає */
export function useNotes(initial: Note[] | (() => Note[])) {
  const [notes, setNotes] = useState<Note[]>(initial)
  const [mode, setMode] = useState(false)
  const [active, setActive] = useState<string | null>(null)
  return {
    notes,
    mode,
    active,
    setMode: (on: boolean) => {
      setMode(on)
      if (!on) setActive(null)
    },
    open: setActive,
    close: () => setActive(null),
    save: (prov: string, text: string) => {
      setNotes((n) => setNote(n, prov, text))
      setActive(null)
    },
    remove: (prov: string) => {
      setNotes((n) => removeNote(n, prov))
      setActive(null)
    }
  }
}
export type NotesState = ReturnType<typeof useNotes>

function NoteForm({ name, initial, canSave, onSave, onDelete, onCancel }: { name: string; initial: string; canSave: boolean; onSave: (text: string) => void; onDelete?: () => void; onCancel: () => void }) {
  const [text, setText] = useState(initial)
  const ref = useRef<HTMLFormElement>(null)
  useEffect(() => ref.current?.scrollIntoView?.({ block: 'nearest' }), [])
  if (!canSave) {
    return (
      <div className="note-form">
        <p role="alert">{t('notes.limit', { max: MAX_NOTES })}</p>
        <button type="button" className="small" onClick={onCancel}>{t('notes.cancel')}</button>
      </div>
    )
  }
  return (
    <form ref={ref} className="note-form" onSubmit={(e) => { e.preventDefault(); onSave(text) }}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onCancel() } }}>
      <label>{t('notes.forProvince', { name })}
        <input autoFocus value={text} maxLength={MAX_NOTE_LEN} aria-label={t('notes.text')} onChange={(e) => setText(e.target.value)} />
      </label>
      <small className="hint">{t('notes.counter', { n: text.length, max: MAX_NOTE_LEN })}</small>
      <div className="row">
        <button type="submit" className="small primary">{t('notes.save')}</button>
        {onDelete && <button type="button" className="small danger" onClick={onDelete}>{t('notes.delete')}</button>}
        <button type="button" className="small" onClick={onCancel}>{t('notes.cancel')}</button>
      </div>
    </form>
  )
}

/** Картка «Мітки» в бічній панелі: перемикач режиму, форма однієї мітки й список усіх */
export function NotesCard({ map, ns }: { map: GameMap; ns: NotesState }) {
  useLang()
  const nameOf = (id: string) => (map.provinces[id] ? provinceName(map.provinces[id]!) : id)
  const current = ns.active ? ns.notes.find((n) => n.prov === ns.active) : undefined
  return (
    <section className="card notes-card">
      <h3>{t('notes.title')}</h3>
      <div className="row">
        <button type="button" className="small" aria-pressed={ns.mode} onClick={() => ns.setMode(!ns.mode)}><MapPin {...ICON} /> {t('notes.mode')}</button>
      </div>
      {ns.mode && <p className="hint">{t('notes.modeHint')}</p>}
      {ns.active && (
        <NoteForm key={ns.active} name={nameOf(ns.active)} initial={current?.text ?? ''} canSave={canAddNote(ns.notes, ns.active)}
          onSave={(text) => ns.save(ns.active!, text)} onDelete={current ? () => ns.remove(ns.active!) : undefined} onCancel={ns.close} />
      )}
      {ns.notes.length > 0
        ? <ul className="notes-list">
            {ns.notes.filter((n) => map.provinces[n.prov]).map((n) => (
              <li key={n.prov}>
                <button type="button" className={n.prov === ns.active ? 'active' : ''} aria-label={t('notes.edit', { name: nameOf(n.prov) })} onClick={() => ns.open(n.prov)}>
                  <b>{nameOf(n.prov)}</b> {safe(n.text)}
                </button>
              </li>
            ))}
          </ul>
        : <p className="empty">{t('notes.empty')}</p>}
      <p className="hint">{t('notes.private')}</p>
    </section>
  )
}
