import { neighborsOf, type EditorDoc } from './mapEdit'

interface Props { doc: EditorDoc; id: string }

const nameOf = (doc: EditorDoc, node: string) => {
  const [prov, coast] = node.split('/')
  return `${doc.map.provinces.find((p) => p.id === prov)?.name ?? prov}${coast ? ` (${coast})` : ''}`
}

/** Режим «Сусіди»: списки ребер вибраної провінції. Ребра з берегами лише для читання. */
export function NeighborsPanel({ doc, id }: Props) {
  const p = doc.map.provinces.find((x) => x.id === id)
  if (!p) return null
  const army = neighborsOf(doc, 'army', id)
  const fleet = neighborsOf(doc, 'fleet', id)
  const coast = [...army.coast, ...fleet.coast]
  return (
    <section className="card">
      <h3>Сусіди: {p.name}</h3>
      <p className="hint">
        Клік по іншій провінції перемикає <b style={{ color: '#e66' }}>армійське</b> ребро, Shift+клік — <b style={{ color: '#6ae' }}>флотське</b>.
      </p>
      <p><b>Армія ({army.whole.length}):</b> {army.whole.map((n) => nameOf(doc, n)).join(', ') || 'немає'}</p>
      <p><b>Флот ({fleet.whole.length}):</b> {fleet.whole.map((n) => nameOf(doc, n)).join(', ') || 'немає'}</p>
      {coast.length > 0 && (
        <>
          <p className="hint">Ребра з берегами (лише перегляд, не змінюються):</p>
          <ul className="coast-list">{coast.map(([a, b]) => <li key={`${a}|${b}`}>{a} — {b}</li>)}</ul>
        </>
      )}
    </section>
  )
}
