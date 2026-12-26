import { useMemo } from 'react'
import { checkPlayable, type MapIssue } from '../../shared/mapCheck'
import { t, useLang } from '../i18n'
import { issueText } from '../mapIssues'
import type { EditorDoc } from './mapEdit'
import { canFix, fixAll, fixIssue } from './mapFix'

interface Row { text: string; issue: MapIssue; fixable: boolean }

/** Перевірка карти валідатором рушія та правилами редактора; що можна, виправляється однією кнопкою */
export function ValidationPanel({ doc, onSet }: { doc: EditorDoc; onSet: (doc: EditorDoc) => void }) {
  const lang = useLang()
  const rows = useMemo(() => {
    if (!lang) return [] // мова змінює текст повідомлень
    const seen = new Map<string, Row>()
    for (const issue of checkPlayable(doc.map, doc.view)) {
      const text = issueText(issue, doc.view.powers)
      if (!seen.has(text)) seen.set(text, { text, issue, fixable: canFix(doc, issue) })
    }
    return [...seen.values()]
  }, [doc, lang])
  const fixable = rows.filter((r) => r.fixable).length
  const fixOne = (issue: MapIssue) => {
    const next = fixIssue(doc, issue)
    if (next) onSet(next)
  }
  return (
    <section className="card">
      <h3>{t('ed.validation')} {rows.length === 0 ? <span className="ok">{t('ed.noErrors')}</span> : <span className="error">{t('ed.problems', { n: rows.length })}</span>}</h3>
      {fixable > 0 && <p><button className="small" onClick={() => onSet(fixAll(doc))}>{t('ed.fixAll', { n: fixable })}</button></p>}
      {rows.length > 0 && (
        <ul className="problems">
          {rows.slice(0, 100).map((r) => (
            <li key={r.text}>
              {r.text}{' '}
              {r.fixable && <button className="small" onClick={() => fixOne(r.issue)}>{t('ed.fix')}</button>}
            </li>
          ))}
        </ul>
      )}
      {rows.length > 100 && <p className="hint">{t('ed.andMore', { n: rows.length - 100 })}</p>}
      {rows.length > fixable && fixable > 0 && <p className="hint">{t('ed.fixHint')}</p>}
    </section>
  )
}
