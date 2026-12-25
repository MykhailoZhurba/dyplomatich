import { provinceName, t, useLang } from '../i18n'
import { CoastPanel, type CoastUi } from './CoastPanel'
import { neighborsOf, type EditorDoc } from './mapEdit'

interface Props {
  doc: EditorDoc
  id: string
  coastUi: CoastUi
  onCoastUi: (ui: CoastUi) => void
  onSet: (doc: EditorDoc) => void
  onTarget: (node: string) => void
}

const nameOf = (doc: EditorDoc, node: string) => {
  const [prov, coast] = node.split('/')
  const found = doc.map.provinces.find((p) => p.id === prov)
  return `${found ? provinceName(found) : prov}${coast ? ` (${coast})` : ''}`
}

/** Режим «Сусіди»: списки ребер вибраної провінції, а для узбережжя ще й керування берегами */
export function NeighborsPanel({ doc, id, coastUi, onCoastUi, onSet, onTarget }: Props) {
  useLang()
  const p = doc.map.provinces.find((x) => x.id === id)
  if (!p) return null
  const army = neighborsOf(doc, 'army', id)
  const fleet = neighborsOf(doc, 'fleet', id)
  return (
    <section className="card">
      <h3>{t('ed.neighbors')} {provinceName(p)}</h3>
      <p className="hint">
        {t('ed.nbClick')} <span className="swatch" style={{ background: '#d22' }} /> <b>{t('ed.nbArmy')}</b> {t('ed.nbEdge')}, {t('ed.nbShift')} <span className="swatch" style={{ background: '#27c' }} /> <b>{t('ed.nbFleet')}</b> {t('ed.nbEdge')}.
      </p>
      <p><b>{t('ed.army')} ({army.whole.length}):</b> {army.whole.map((n) => nameOf(doc, n)).join(', ') || t('ed.none')}</p>
      <p><b>{t('ed.fleet')} ({fleet.whole.length}):</b> {fleet.whole.map((n) => nameOf(doc, n)).join(', ') || t('ed.none')}</p>
      <CoastPanel doc={doc} id={id} ui={coastUi} onUi={onCoastUi} onSet={onSet} onTarget={onTarget} />
    </section>
  )
}
