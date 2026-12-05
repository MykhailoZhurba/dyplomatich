import { TextField, NumField } from './fields'
import { setGeometry, setProvince, setStartUnit, startUnitKind, type EditorDoc, type StartUnitKind } from './mapEdit'

interface Props {
  doc: EditorDoc
  id: string
  onLive: (doc: EditorDoc) => void
  onSet: (doc: EditorDoc) => void
  onSettle: () => void
}

const TYPES = [['land', 'Суходіл'], ['coast', 'Узбережжя'], ['water', 'Море']] as const

/** Режим «Властивості»: назва, тип, ЦС, власник, стартовий юніт */
export function PropertiesPanel({ doc, id, onLive, onSet, onSettle }: Props) {
  const p = doc.map.provinces.find((x) => x.id === id)
  if (!p) return null
  const water = p.type === 'water'
  const unit = startUnitKind(doc, id)
  return (
    <section className="card">
      <h3>Властивості: {p.name} <small className="muted">({id})</small></h3>
      <div className="form-col">
        <TextField label="Назва" value={p.name} onChange={(name) => onLive(setProvince(doc, id, { name }))} onSettle={onSettle} />
        <label>Тип
          <select value={p.type} onChange={(e) => onSet(setProvince(doc, id, { type: e.target.value as typeof p.type }))}>
            {TYPES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={p.supplyCenter} disabled={water} onChange={(e) => onSet(setProvince(doc, id, { supplyCenter: e.target.checked }))} />
          Центр постачання (ЦС)
        </label>
        <label>Початковий власник
          <select value={p.initialOwner ?? ''} disabled={water} onChange={(e) => onSet(setProvince(doc, id, { initialOwner: e.target.value || undefined }))}>
            <option value="">нейтральна</option>
            {doc.map.powers.map((pw) => <option key={pw} value={pw}>{doc.view.powers[pw]?.name ?? pw}</option>)}
          </select>
        </label>
        <label>Стартовий юніт
          <select value={unit} disabled={water || !p.initialOwner} onChange={(e) => onSet(setStartUnit(doc, id, e.target.value as StartUnitKind))}>
            <option value="none">немає</option>
            {p.type !== 'water' && <option value="army">армія</option>}
            {p.type !== 'land' && <option value="fleet">флот</option>}
          </select>
        </label>
        {!p.initialOwner && !water && <p className="hint">Стартовий юніт ставиться власнику провінції: спершу оберіть власника.</p>}
      </div>
    </section>
  )
}

interface LabelsProps { doc: EditorDoc; id: string; onLive: (doc: EditorDoc) => void; onSettle: () => void }

/** Режим «Підписи»: поворот, розмір шрифту, довжина тексту; точки перетягуються на карті */
export function LabelsPanel({ doc, id, onLive, onSettle }: LabelsProps) {
  const g = doc.view.geometry[id]
  const p = doc.map.provinces.find((x) => x.id === id)
  if (!g || !p) return null
  return (
    <section className="card">
      <h3>Підпис: {p.name}</h3>
      <p className="hint"><span className="swatch" style={{ background: '#2a7' }} /> підпис, <span className="swatch" style={{ background: '#27c' }} /> юніт, <span className="swatch" style={{ background: '#d6a21e' }} /> ЦС: перетягуйте точки на карті.</p>
      <div className="form-col">
        <NumField label="Поворот, °" value={g.rot} min={-180} max={180} onChange={(rot) => onLive(setGeometry(doc, id, { rot }))} onSettle={onSettle} />
        <NumField label="Розмір шрифту" value={g.fs} min={5} max={60} step={0.1} onChange={(fs) => onLive(setGeometry(doc, id, { fs }))} onSettle={onSettle} />
        <NumField label="Довжина тексту" value={g.tl} min={10} max={600} onChange={(tl) => onLive(setGeometry(doc, id, { tl }))} onSettle={onSettle} />
      </div>
    </section>
  )
}
