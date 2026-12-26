import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { t, useLang } from './i18n'
import { ICON } from './icon'
import { stepTab } from './sideTabKeys'

export type SideTabId = 'orders' | 'units' | 'diplomacy' | 'powers' | 'log' | 'lead' | 'press'

export interface SideTab {
  id: SideTabId
  label: string
  icon: LucideIcon
  /** Скільки справ чекає у вкладці: число біля підпису */
  count?: number
  /** Є нове: крапка біля значка */
  mark?: boolean
  content: ReactNode
}

interface Props {
  tabs: SideTab[]
  active: SideTabId
  onTab: (id: SideTabId) => void
}

/**
 * Закладки бічного аркуша: кожен вид дій на своїй сторінці. Смужка прилипає вгорі, коли аркуш прокручують.
 * Сховані сторінки лишаються в DOM, щоб недописана мітка чи договір не зникали при перемиканні.
 */
export function SideTabs({ tabs, active, onTab }: Props) {
  useLang()
  const strip = useRef<HTMLDivElement>(null)
  const pages = useRef<HTMLDivElement>(null)
  // Нова сторінка починається згори, навіть якщо попередню прокрутили далеко вниз
  useEffect(() => {
    const scroller = strip.current?.parentElement
    if (!scroller || !strip.current || !pages.current) return
    const top = pages.current.offsetTop - strip.current.offsetHeight
    if (scroller.scrollTop > top) scroller.scrollTop = top
  }, [active])
  const onKeyDown = (e: KeyboardEvent) => {
    const next = stepTab(tabs.map((x) => x.id), active, e.key)
    if (!next) return
    e.preventDefault()
    onTab(next)
    strip.current?.querySelector<HTMLElement>(`#side-tab-${next}`)?.focus()
  }
  // Шість вкладок у вузькому аркуші не вміщають підписів
  const crowded = tabs.length > 5
  return (
    <>
      <div className={`side-tabs${crowded ? ' crowded' : ''}`} role="tablist" aria-label={t('side.tabs')} ref={strip} onKeyDown={onKeyDown}>
        {tabs.map(({ id, label, icon: Icon, count, mark }) => (
          <button key={id} id={`side-tab-${id}`} type="button" role="tab" aria-selected={id === active} aria-controls={`side-page-${id}`}
            tabIndex={id === active ? 0 : -1} aria-label={count ? t('side.waiting', { label, n: count }) : mark ? `${label}: ${t('press.new')}` : crowded ? label : undefined} title={crowded ? label : undefined} onClick={() => onTab(id)}>
            <Icon {...ICON} size={18} />
            <span>{label}</span>
            {!!count && <b className="side-count">{count}</b>}
            {!count && mark && <i className="side-mark" aria-hidden="true" />}
          </button>
        ))}
      </div>
      <div ref={pages}>
        {tabs.map(({ id, content }) => (
          <div key={id} id={`side-page-${id}`} className="side-page" role="tabpanel" aria-labelledby={`side-tab-${id}`} hidden={id !== active}>{content}</div>
        ))}
      </div>
    </>
  )
}
