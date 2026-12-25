import { useEffect, useRef } from 'react'
import type { GameMap, PowerId, SummaryEvent, TurnSummary as Summary } from '../core'
import { SUMMARY_KIND_ORDER } from '../core'
import { isReplayable, replayableIndices } from './eventReplay'
import { t, useLang } from './i18n'
import type { MapView as View } from './mapData'
import { PowerIcon } from './PowerIcon'
import { describeEvent } from './summaryText'
import { ICON } from './icon'
import { ArrowLeft, ChevronLeft, ChevronRight, RotateCcw, X } from 'lucide-react'

interface Props {
  map: GameMap
  view: View
  summary: Summary
  /** Держава глядача: її рядки виділяються. Без неї (локальна гра) виділення немає */
  you?: PowerId | null
  /** Подія, що показується на карті: вікно стискається в панель збоку */
  selected: number | null
  onSelect: (index: number | null) => void
  onReplay: () => void
  /** Наступна (1) чи попередня (-1) подія */
  onStep: (delta: 1 | -1) => void
  onClose: () => void
}

/** Скільки перших рядків з'являються по черзі: далі всі разом, щоб довгий підсумок не тягнувся */
const STAGGER_ROWS = 14

const FOCUSABLE = 'button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'

/** Tab не виходить за межі вікна */
export function trapTab(e: React.KeyboardEvent<HTMLElement>): void {
  if (e.key !== 'Tab') return
  const items = [...e.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE)]
  const first = items[0]
  const last = items[items.length - 1]
  if (!first || !last) return
  const active = document.activeElement
  if (e.shiftKey && (active === first || active === e.currentTarget)) {
    e.preventDefault()
    last.focus()
  } else if (!e.shiftKey && active === last) {
    e.preventDefault()
    first.focus()
  }
}

/**
 * «Підсумок ходу»: вікно поверх гри (модальне, із затемненням), події з'являються по черзі.
 * Клік по події стискає вікно в панель збоку, а карта показує, що там відбулося (див. `useSummaryLayer`).
 */
export function TurnSummary(props: Props) {
  useLang()
  const { map, view, summary, selected } = props
  const event = selected !== null ? summary.events[selected] : undefined
  return event && selected !== null
    ? <Docked {...props} event={event} index={selected} />
    : <Listing {...props} map={map} view={view} />
}

/** Повертає фокус туди, де він був до відкриття вікна, і ставить його у вікно */
export function useDialogFocus(ref: React.RefObject<HTMLElement | null>, key: unknown): void {
  useEffect(() => {
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null
    ref.current?.focus({ preventScroll: true })
    return () => before?.focus?.({ preventScroll: true })
  }, [key])
}

function Listing({ map, view, summary, you, onSelect, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  useDialogFocus(ref, 'list')
  const rows = summary.events.map((e, index) => ({ e, index }))
  const groups = SUMMARY_KIND_ORDER.map((kind) => ({ kind, rows: rows.filter((r) => r.e.kind === kind) })).filter((g) => g.rows.length)
  let shown = 0
  const row = ({ e, index }: { e: SummaryEvent; index: number }) => {
    const look = e.power ? view.powers[e.power] : undefined
    const inner = (
      <>
        {e.power && e.kind !== 'allianceBroken' && e.kind !== 'victory' ? <PowerIcon look={look} id={e.power} size={16} /> : null}
        <span>{describeEvent(map, view, e)}</span>
        {isReplayable(e) && <span className="summary-go"><ChevronRight {...ICON} /></span>}
      </>
    )
    const style = { '--i': Math.min(shown++, STAGGER_ROWS) } as React.CSSProperties
    return (
      <li key={index} className={`summary-item${you && e.power === you ? ' mine' : ''}`} style={style}>
        {isReplayable(e)
          ? <button type="button" className="summary-row" onClick={() => onSelect(index)}>{inner}</button>
          : <div className="summary-row">{inner}</div>}
      </li>
    )
  }
  return (
    <div className="summary-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div ref={ref} tabIndex={-1} className="card summary-dialog" role="dialog" aria-modal="true" aria-labelledby="summary-title"
        onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } else trapTab(e) }}>
        <div className="summary-head">
          <h3 id="summary-title">{t('summary.title', { turn: summary.turn })}</h3>
          <button type="button" className="small ghost icon-button" onClick={onClose} aria-label={t('common.close')} title={t('common.close')}><X {...ICON} /></button>
        </div>
        {groups.length === 0 && <p className="empty">{t('summary.empty')}</p>}
        <div className="summary-scroll">
          {groups.map((g) => (
            <div key={g.kind} className={`summary-group ${g.kind}`}>
              <h4>{t(`summary.group.${g.kind}`)} <span className="count">{g.rows.length}</span></h4>
              <ul>{g.rows.map(row)}</ul>
            </div>
          ))}
          {!!summary.more && <p className="hint">{t('summary.more', { n: summary.more })}</p>}
        </div>
        {groups.length > 0 && <p className="hint">{t('summary.hint')}</p>}
        <button type="button" className="primary summary-ok" onClick={onClose}>{t('summary.ok')}</button>
      </div>
    </div>
  )
}

/** Подію показано на карті: вікно стало панеллю збоку, карта не затемнена */
function Docked({ map, view, summary, event, index, onReplay, onStep, onSelect, onClose }: Props & { event: SummaryEvent; index: number }) {
  const ref = useRef<HTMLElement>(null)
  useDialogFocus(ref, index)
  const all = replayableIndices(summary.events)
  const at = all.indexOf(index)
  const back = () => onSelect(null)
  return (
    <aside ref={ref} tabIndex={-1} className="card summary-dock" role="dialog" aria-modal="false" aria-label={t('summary.title', { turn: summary.turn })}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); back() } else trapTab(e) }}>
      <div className="summary-head">
        <span className="summary-count" aria-live="polite">{at + 1} / {all.length}</span>
        <button type="button" className="small ghost icon-button" onClick={onClose} aria-label={t('common.close')} title={t('common.close')}><X {...ICON} /></button>
      </div>
      <p className="summary-event" role="status">{describeEvent(map, view, event)}</p>
      <div className="summary-dock-actions">
        <button type="button" className="small" onClick={() => onStep(-1)} disabled={at <= 0} aria-label={t('summary.prev')} title={t('summary.prev')}><ChevronLeft {...ICON} /></button>
        <button type="button" className="small" onClick={onReplay}><RotateCcw {...ICON} /> {t('summary.replay')}</button>
        <button type="button" className="small" onClick={() => onStep(1)} disabled={at >= all.length - 1} aria-label={t('summary.next')} title={t('summary.next')}><ChevronRight {...ICON} /></button>
      </div>
      <button type="button" className="small ghost" onClick={back}><ArrowLeft {...ICON} /> {t('summary.back')}</button>
    </aside>
  )
}
