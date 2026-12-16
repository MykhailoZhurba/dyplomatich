import { useCallback, useEffect, useMemo, useState, type ComponentProps, type ReactNode } from 'react'
import type { GameMap, GameState, Order, PowerId, TurnSummary as Summary } from '../core'
import { eventStage, stepEvent } from './eventReplay'
import type { MapView } from './MapView'
import type { MapView as View } from './mapData'
import { prefersReducedMotion } from './motion'
import { TurnSummary } from './TurnSummary'

/** Стан вікна підсумку. Живе над екраном гри (у мережевій грі той перемонтовується щофази), тому окремо від показу */
export interface SummaryUi {
  open: boolean
  /** Номер події в `summary.events`, яку показано на карті */
  selected: number | null
  /** Росте з кожним показом: повтор і нова подія центрують карту й програють перегляд знову */
  run: number
  show: () => void
  close: () => void
  select: (index: number | null) => void
  replay: () => void
}

export function useSummaryUi(): SummaryUi {
  const [state, setState] = useState({ open: false, selected: null as number | null, run: 0 })
  const show = useCallback(() => setState((s) => ({ open: true, selected: null, run: s.run + 1 })), [])
  const close = useCallback(() => setState((s) => ({ ...s, open: false, selected: null })), [])
  const select = useCallback((selected: number | null) => setState((s) => ({ ...s, selected, run: s.run + 1 })), [])
  const replay = useCallback(() => setState((s) => ({ ...s, run: s.run + 1 })), [])
  return useMemo(() => ({ ...state, show, close, select, replay }), [state, show, close, select, replay])
}

/** Скільки дошка стоїть «як було» перед рухом, мс; перед цим короткий миттєвий скид без переходів */
const START_HOLD_MS = 900
const SNAP_MS = 80
/** Частка ширини карти, на яку цілі зсунуто від панелі зліва */
const PANEL_SHIFT = 0.16

type MapProps = Partial<ComponentProps<typeof MapView>>

interface Args {
  map: GameMap
  view: View
  summary: Summary | null | undefined
  /** Дошка до розрахунку: без неї події показуються лише на поточній дошці */
  base: GameState | null
  now: GameState
  /** Власні накази глядача (у грі на одному ПК усі) */
  ownOrders: Order[]
  you: PowerId | null
}

/**
 * Вікно підсумку й перегляд події на карті. Повертає вікно (його кладуть над грою) і властивості,
 * які підміняють `state`, `orders`, `focus` та ефекти `MapView`, поки подія показується.
 */
export function useSummaryLayer(ui: SummaryUi, a: Args): { dialog: ReactNode; mapProps: MapProps } {
  const { summary, base, now, map, ownOrders } = a
  const event = ui.open && summary && ui.selected !== null ? summary.events[ui.selected] : undefined
  const stage = useMemo(() => (event ? eventStage(map, base, now, event, ownOrders) : null), [event, map, base, now, ownOrders])
  const [step, setStep] = useState({ at: 'end' as 'start' | 'end', instant: false })
  useEffect(() => {
    if (!stage) return
    if (prefersReducedMotion()) {
      setStep({ at: 'end', instant: true })
      return
    }
    // Спершу миттєво на початок, потім пауза з стрілками, далі юніти йдуть самі (CSS-перехід за id)
    setStep({ at: 'start', instant: true })
    const settle = setTimeout(() => setStep({ at: 'start', instant: false }), SNAP_MS)
    const go = setTimeout(() => setStep({ at: 'end', instant: false }), START_HOLD_MS)
    return () => {
      clearTimeout(settle)
      clearTimeout(go)
    }
  }, [stage, ui.run])

  const mapProps: MapProps = stage
    ? {
        state: step.at === 'start' ? stage.start : stage.end,
        orders: step.at === 'start' ? stage.arrows : [],
        fx: step.at === 'end' ? stage.fx : undefined,
        instant: step.instant,
        focus: { provinces: stage.provinces, n: ui.run, shift: PANEL_SHIFT },
        selected: null,
        onSelectUnit: undefined,
        onPickTarget: undefined,
        onPickProvince: undefined,
        targets: [],
        pickableUnits: []
      }
    : {}
  const dialog = ui.open && summary
    ? (
      <TurnSummary map={map} view={a.view} summary={summary} you={a.you} selected={stage ? ui.selected : null}
        onSelect={ui.select} onReplay={ui.replay} onClose={ui.close}
        onStep={(delta) => ui.selected !== null && ui.select(stepEvent(summary.events, ui.selected, delta) ?? ui.selected)} />
    )
    : null
  return { dialog, mapProps }
}
