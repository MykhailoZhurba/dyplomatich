import { useEffect, useRef } from 'react'
import type { GameMap, PowerId, SummaryEvent, SummaryKind, TurnSummary as Summary } from '../core'
import { SUMMARY_KIND_ORDER } from '../core'
import { t, useLang } from './i18n'
import type { MapView as View } from './mapData'
import { PowerIcon } from './PowerIcon'
import { describeEvent } from './summaryText'

interface Props {
  map: GameMap
  view: View
  summary: Summary
  /** Держава глядача: її рядки виділяються. Без неї (локальна гра) виділення немає */
  you?: PowerId | null
  /** Клік по рядку: показати провінцію на карті */
  onFocus: (province: string) => void
  onClose: () => void
}

/** Картка «Підсумок ходу» поверх карти: події згруповано за видом, рядок із провінцією клікається */
export function TurnSummary({ map, view, summary, you, onFocus, onClose }: Props) {
  useLang()
  const ref = useRef<HTMLElement>(null)
  useEffect(() => ref.current?.focus({ preventScroll: true }), [summary.turn, summary.phase])
  const groups = SUMMARY_KIND_ORDER.map((kind) => ({ kind, events: summary.events.filter((e) => e.kind === kind) })).filter((g) => g.events.length)
  const row = (e: SummaryEvent, i: number) => {
    const text = describeEvent(map, view, e)
    const look = e.power ? view.powers[e.power] : undefined
    const mine = !!you && e.power === you
    const inner = (
      <>
        {e.power && e.kind !== 'allianceBroken' && e.kind !== 'victory' ? <PowerIcon look={look} id={e.power} size={16} /> : null}
        <span>{text}</span>
      </>
    )
    const focus = e.provinces[0]
    return (
      <li key={i} className={mine ? 'mine' : undefined}>
        {focus
          ? <button type="button" className="summary-row" onClick={() => onFocus(focus)}>{inner}</button>
          : <div className="summary-row">{inner}</div>}
      </li>
    )
  }
  return (
    <section ref={ref} tabIndex={-1} className="card summary-card" role="region" aria-label={t('summary.title', { turn: summary.turn })}
      onKeyDown={(e) => { if (e.key === 'Escape') onClose() }}>
      <div className="summary-head">
        <h3>{t('summary.title', { turn: summary.turn })}</h3>
        <button type="button" className="small ghost" onClick={onClose} aria-label={t('common.close')} title={t('common.close')}>✕</button>
      </div>
      {groups.length === 0 && <p className="empty">{t('summary.empty')}</p>}
      <div className="summary-scroll">
        {groups.map((g: { kind: SummaryKind; events: SummaryEvent[] }) => (
          <div key={g.kind} className={`summary-group ${g.kind}`}>
            <h4>{t(`summary.group.${g.kind}`)} <span className="count">{g.events.length}</span></h4>
            <ul>{g.events.map(row)}</ul>
          </div>
        ))}
        {!!summary.more && <p className="hint">{t('summary.more', { n: summary.more })}</p>}
      </div>
      {groups.length > 0 && <p className="hint">{t('summary.hint')}</p>}
    </section>
  )
}
