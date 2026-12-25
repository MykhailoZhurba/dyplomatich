import { useLayoutEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { formStatus, nextPaintTurn, type GameMap, type GameState, type Phase, type PowerId } from '../core'
import { powerName, t } from './i18n'
import { turnLabel, weekLabel } from './i18n/calendar'
import type { MapView as View } from './mapData'
import { PowerIcon } from './PowerIcon'

/** Місце у верхній смузі застосунку, куди партія виводить свій стан */
export const HUD_ID = 'hud'

/** Кроки циклу ХІД → ПОФАРБУВАННЯ → ХІД → ФОРМ; відступ стоїть на місці свого ходу */
export function phaseSteps(state: Pick<GameState, 'phase' | 'afterMove'>): { steps: Phase[]; now: number } {
  const second = state.afterMove === 'form' || state.phase === 'form'
  const half = second ? 2 : 0
  const now = half + (state.phase === 'paint' || state.phase === 'form' ? 1 : 0)
  const steps: Phase[] = ['move', 'paint', 'move', 'form']
  return { steps: steps.map((s, i) => (i === now ? state.phase : s)), now }
}

interface Props {
  map: GameMap
  state: GameState
  view: View
  power: PowerId | null
  /** Меню партії праворуч */
  menu: ReactNode
}

/** Смуга стану партії: держава, дата, цикл фаз, ТЦК і юніти */
export function Hud({ map, state, view, power, menu }: Props) {
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  useLayoutEffect(() => setSlot(document.getElementById(HUD_ID)), [])
  if (!slot) return null
  const over = state.winners.length > 0
  const { steps, now } = phaseSteps(state)
  const centres = Object.values(map.provinces).filter((p) => p.supplyCenter)
  const st = power ? formStatus(state, power) : null
  return createPortal(
    <div className="hud">
      {power && <div className="hud-power" title={t('game.youPlay')}><PowerIcon look={view.powers[power]} id={power} size={26} powers={view.powers} />{powerName(view.powers[power], power)}</div>}
      <div className="hud-date"><b>{turnLabel(state)}</b><small>{weekLabel(state.turn, state.options?.startWeek)}</small></div>
      {!over && (
        <ol className="phase-track" aria-label={t('hud.phases')} title={t('phase.paintAfter', { turn: nextPaintTurn(state) })}>
          {steps.map((s, i) => <li key={i} className={i === now ? 'now' : i < now ? 'past' : ''} aria-current={i === now ? 'step' : undefined}><span>{t(`phase.${s}`)}</span></li>)}
        </ol>
      )}
      {power && st && (
        <>
          <div className="hud-stat"><b>{centres.filter((p) => state.owners[p.id] === power).length}</b>{t('hud.centres', { total: centres.length })}</div>
          <div className="hud-stat"><b>{st.units}</b>{t('hud.units', { limit: st.limit })}</div>
        </>
      )}
      <div className="hud-menu">{menu}</div>
    </div>,
    slot
  )
}
