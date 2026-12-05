import { useMemo } from 'react'
import { validateDoc, type EditorDoc } from './mapEdit'

/** Перевірка карти валідатором рушія та правилами редактора */
export function ValidationPanel({ doc }: { doc: EditorDoc }) {
  const errors = useMemo(() => validateDoc(doc), [doc])
  return (
    <section className="card">
      <h3>Перевірка карти {errors.length === 0 ? <span className="ok">без помилок</span> : <span className="error">проблем: {errors.length}</span>}</h3>
      {errors.length > 0 && <ul className="problems">{errors.slice(0, 100).map((e) => <li key={e}>{e}</li>)}</ul>}
      {errors.length > 100 && <p className="hint">…і ще {errors.length - 100}</p>}
    </section>
  )
}
