/** Крок «Море й держави»: пензлі та список держав */
import { useState } from 'react'
import { MAP_LIMITS } from '../../../shared/mapCheck'
import type { TraceDoc } from '../../../shared/mapTrace/types'
import { powerName, t, useLang } from '../../i18n'
import { ICON } from '../../icon'
import { Ban, Paintbrush, Plus, Ship, Star, Swords, Trash2, Waves, Wheat } from 'lucide-react'
import { addPower, removePower, setPower, type Brush, type BrushHint } from './traceState'

const BRUSHES = [['sea', Waves], ['neutral', Wheat], ['blocked', Ban], ['sc', Star], ['army', Swords], ['fleet', Ship]] as const

interface Props {
  doc: TraceDoc
  brush: Brush
  hint: BrushHint | null
  onBrush: (brush: Brush) => void
  onSet: (doc: TraceDoc) => void
  onLive: (doc: TraceDoc) => void
  onSettle: () => void
}

export function PaintPanel({ doc, brush, hint, onBrush, onSet, onLive, onSettle }: Props) {
  useLang()
  const [deleting, setDeleting] = useState<string | null>(null)
  const remove = (id: string) => {
    setDeleting(null)
    if (typeof brush === 'object' && brush.power === id) onBrush('sea')
    onSet(removePower(doc, id))
  }
  return (
    <>
      <section className="card">
        <h3>{t('trace.brushes')}</h3>
        <div className="trace-brushes">
          {BRUSHES.map(([id, Icon]) => (
            <button key={id} type="button" data-brush={id} aria-pressed={brush === id} onClick={() => onBrush(id)}>
              <Icon {...ICON} /> {t(`trace.brush.${id}`)}
            </button>
          ))}
        </div>
        <p className="hint" role="status">{t(hint ? `trace.hint.${hint}` : 'trace.brush.hint')}</p>
      </section>
      <section className="card">
        <h3>{t('trace.powers')}</h3>
        <ul className="trace-powers">
          {doc.powers.map((p) => {
            const name = powerName(p, p.id)
            const active = typeof brush === 'object' && brush.power === p.id
            return (
              <li key={p.id} data-power={p.id}>
                <div className="trace-power">
                  <button type="button" aria-pressed={active} aria-label={t('trace.power.paint', { name })} title={t('trace.power.paint', { name })} onClick={() => onBrush({ power: p.id })}>
                    <Paintbrush {...ICON} /> <span className="swatch" style={{ background: p.color }} />
                  </button>
                  <input type="text" value={name} maxLength={MAP_LIMITS.nameLength} aria-label={t('trace.power.name', { id: p.id })}
                    onChange={(e) => onLive(setPower(doc, p.id, { name: e.target.value }))} onBlur={onSettle} />
                  <input type="color" value={p.color} aria-label={t('trace.power.color', { id: p.id })}
                    onChange={(e) => onLive(setPower(doc, p.id, { color: e.target.value }))} onBlur={onSettle} />
                  <button type="button" className="ghost" disabled={doc.powers.length <= MAP_LIMITS.powersMin}
                    aria-label={t('trace.power.delete', { name })} title={t('trace.power.delete', { name })} onClick={() => setDeleting(p.id)}>
                    <Trash2 {...ICON} />
                  </button>
                </div>
                {deleting === p.id && (
                  <div className="row">
                    <span>{t('trace.power.confirm', { name })}</span>
                    <button type="button" className="small" onClick={() => remove(p.id)}>{t('ed.pw.confirmYes')}</button>
                    <button type="button" className="small ghost" onClick={() => setDeleting(null)}>{t('common.back')}</button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
        <button type="button" className="small" disabled={doc.powers.length >= MAP_LIMITS.powersMax} onClick={() => onSet(addPower(doc))}>
          <Plus {...ICON} /> {t('trace.power.add')}
        </button>
      </section>
    </>
  )
}
