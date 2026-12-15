import { powerName, provinceName, t, useLang } from '../i18n'
import { TextField, NumField } from './fields'
import { listCoasts } from './coastEdit'
import { setGeometry, setProvince, setStartCoast, setStartUnit, startUnitCoast, startUnitKind, type EditorDoc, type StartUnitKind } from './mapEdit'

interface Props {
  doc: EditorDoc
  id: string
  onLive: (doc: EditorDoc) => void
  onSet: (doc: EditorDoc) => void
  onSettle: () => void
}

/** Режим «Властивості»: назва, тип, ЦС, власник, стартовий юніт */
export function PropertiesPanel({ doc, id, onLive, onSet, onSettle }: Props) {
  useLang()
  const p = doc.map.provinces.find((x) => x.id === id)
  if (!p) return null
  const water = p.type === 'water'
  const unit = startUnitKind(doc, id)
  const coasts = listCoasts(doc, id)
  return (
    <section className="card">
      <h3>{t('ed.properties')} {provinceName(p)} <small className="muted">({id})</small></h3>
      <div className="form-col">
        <TextField label={t('ed.name')} value={p.name} onChange={(name) => onLive(setProvince(doc, id, { name }))} onSettle={onSettle} />
        <TextField label={t('ed.nameEn')} value={p.nameEn ?? ''} onChange={(nameEn) => onLive(setProvince(doc, id, { nameEn }))} onSettle={onSettle} />
        <label>{t('ed.type')}
          <select value={p.type} onChange={(e) => onSet(setProvince(doc, id, { type: e.target.value as typeof p.type }))}>
            {(['land', 'coast', 'water'] as const).map((v) => <option key={v} value={v}>{t(`ed.type.${v}`)}</option>)}
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={p.supplyCenter} disabled={water} onChange={(e) => onSet(setProvince(doc, id, { supplyCenter: e.target.checked }))} />
          {t('ed.supplyCenter')}
        </label>
        <label>{t('ed.owner')}
          <select value={p.initialOwner ?? ''} disabled={water} onChange={(e) => onSet(setProvince(doc, id, { initialOwner: e.target.value || undefined }))}>
            <option value="">{t('ed.neutral')}</option>
            {doc.map.powers.map((pw) => <option key={pw} value={pw}>{powerName(doc.view.powers[pw], pw)}</option>)}
          </select>
        </label>
        <label>{t('ed.startUnit')}
          <select value={unit} disabled={water || !p.initialOwner} onChange={(e) => onSet(setStartUnit(doc, id, e.target.value as StartUnitKind))}>
            <option value="none">{t('ed.none')}</option>
            {p.type !== 'water' && <option value="army">{t('unit.armyLower')}</option>}
            {p.type !== 'land' && <option value="fleet">{t('unit.fleetLower')}</option>}
          </select>
        </label>
        {unit === 'fleet' && coasts.length > 0 && (
          <label>{t('ed.coastUnit')}
            <select value={startUnitCoast(doc, id) ?? ''} onChange={(e) => onSet(setStartCoast(doc, id, e.target.value))}>
              {coasts.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
        )}
        {!p.initialOwner && !water && <p className="hint">{t('ed.startUnitHint')}</p>}
      </div>
    </section>
  )
}

interface LabelsProps { doc: EditorDoc; id: string; onLive: (doc: EditorDoc) => void; onSettle: () => void }

/** Режим «Підписи»: поворот, розмір шрифту, довжина тексту; точки перетягуються на карті */
export function LabelsPanel({ doc, id, onLive, onSettle }: LabelsProps) {
  useLang()
  const g = doc.view.geometry[id]
  const p = doc.map.provinces.find((x) => x.id === id)
  if (!g || !p) return null
  return (
    <section className="card">
      <h3>{t('ed.label')} {provinceName(p)}</h3>
      <p className="hint"><span className="swatch" style={{ background: '#2a7' }} /> {t('ed.ptLabel')}, <span className="swatch" style={{ background: '#27c' }} /> {t('ed.ptUnit')}, <span className="swatch" style={{ background: '#d6a21e' }} /> {t('ed.ptSc')}: {t('ed.dragPoints')}</p>
      <div className="form-col">
        <NumField label={t('ed.rotation')} value={g.rot} min={-180} max={180} onChange={(rot) => onLive(setGeometry(doc, id, { rot }))} onSettle={onSettle} />
        <NumField label={t('ed.fontSize')} value={g.fs} min={5} max={60} step={0.1} onChange={(fs) => onLive(setGeometry(doc, id, { fs }))} onSettle={onSettle} />
        <NumField label={t('ed.textLength')} value={g.tl} min={10} max={600} onChange={(tl) => onLive(setGeometry(doc, id, { tl }))} onSettle={onSettle} />
      </div>
    </section>
  )
}
