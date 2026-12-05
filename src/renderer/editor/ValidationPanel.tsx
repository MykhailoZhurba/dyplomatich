import { useMemo } from 'react'
import { t, useLang } from '../i18n'
import { validateDoc, type EditorDoc } from './mapEdit'

/** Перевірка карти валідатором рушія та правилами редактора */
export function ValidationPanel({ doc }: { doc: EditorDoc }) {
  const lang = useLang()
  const errors = useMemo(() => (lang ? validateDoc(doc) : []), [doc, lang]) // мова змінює текст повідомлень
  return (
    <section className="card">
      <h3>{t('ed.validation')} {errors.length === 0 ? <span className="ok">{t('ed.noErrors')}</span> : <span className="error">{t('ed.problems', { n: errors.length })}</span>}</h3>
      {errors.length > 0 && <ul className="problems">{errors.slice(0, 100).map((e) => <li key={e}>{e}</li>)}</ul>}
      {errors.length > 100 && <p className="hint">{t('ed.andMore', { n: errors.length - 100 })}</p>}
    </section>
  )
}
