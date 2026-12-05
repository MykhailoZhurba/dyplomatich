import { provinceName, t, useLang } from '../i18n'
import { neighborsOf, type EditorDoc } from './mapEdit'

interface Props { doc: EditorDoc; id: string }

const nameOf = (doc: EditorDoc, node: string) => {
  const [prov, coast] = node.split('/')
  const found = doc.map.provinces.find((p) => p.id === prov)
  return `${found ? provinceName(found) : prov}${coast ? ` (${coast})` : ''}`
}

/** Режим «Сусіди»: списки ребер вибраної провінції. Ребра з берегами лише для читання. */
export function NeighborsPanel({ doc, id }: Props) {
  useLang()
  const p = doc.map.provinces.find((x) => x.id === id)
  if (!p) return null
  const army = neighborsOf(doc, 'army', id)
  const fleet = neighborsOf(doc, 'fleet', id)
  const coast = [...army.coast, ...fleet.coast]
  return (
    <section className="card">
      <h3>{t('ed.neighbors')} {provinceName(p)}</h3>
      <p className="hint">
        {t('ed.nbClick')} <b style={{ color: '#e66' }}>{t('ed.nbArmy')}</b> {t('ed.nbEdge')}, {t('ed.nbShift')} <b style={{ color: '#6ae' }}>{t('ed.nbFleet')}</b> {t('ed.nbEdge')}.
      </p>
      <p><b>{t('ed.army')} ({army.whole.length}):</b> {army.whole.map((n) => nameOf(doc, n)).join(', ') || t('ed.none')}</p>
      <p><b>{t('ed.fleet')} ({fleet.whole.length}):</b> {fleet.whole.map((n) => nameOf(doc, n)).join(', ') || t('ed.none')}</p>
      {coast.length > 0 && (
        <>
          <p className="hint">{t('ed.coastEdges')}</p>
          <ul className="coast-list">{coast.map(([a, b]) => <li key={`${a}|${b}`}>{a} — {b}</li>)}</ul>
        </>
      )}
    </section>
  )
}
