import { useEffect, useMemo, useRef, useState } from 'react'
import type { GameMap, GameState, Order } from '../core'
import { areFriends, nextPaintTurn, provOf } from '../core'
import { useA11y } from './a11y'
import { PatternDef } from './PatternDef'
import { SMALL_PATTERN_SCALE } from './PowerIcon'
import { fitLabel, powerName, provinceName, safe, t, unitName, useLang } from './i18n'
import soldierImg from './assets/soldier.png?inline'
import { cityImage } from './cityStyles'
import fleetImg from './assets/fleet.png?inline'
import { ORDER_COLORS } from './orderLook'
import { armySpot, facingOf, fleetSpot, squadSlots } from './unitSpots'
import type { MapView as View } from './mapData'
import type { UnitFx } from './eventReplay'
import { DRAG_THRESHOLD, fitClear, fitPoints, MAX_ZOOM, panBox, zoomAt, type Box, type Cover } from './mapZoom'
import type { Note } from './notes'
import { coastPath, nationalBorders } from './mapBorders'
import { ChartFrame, CompassRose, SEA, Waterlines } from './MapChart'
import { provinceInfo, willBecomeMine } from './provinceInfo'
import { ProvinceTip } from './ProvinceTip'
import { ICON } from './icon'
import { useSettings } from './settings'
import { Maximize, Minus, Plus } from 'lucide-react'

const NEUTRAL = '#e6d8b0'
const IMPASSABLE = '#a9a79c'
const INK = '#4a3b26'
const LABEL_INK = '#2a1d0f'

interface Props {
  map: GameMap
  view: View
  state: GameState
  /** Чернетка наказів для малювання стрілок */
  orders?: Order[]
  selected?: string | null
  onSelectUnit?: (id: string) => void
  /** Куди може піти вибраний юніт: ці провінції підсвічуються й клікаються */
  targets?: string[]
  onPickTarget?: (node: string) => void
  /** Сусідні провінції зі своїми юнітами в режимі Мув: інший колір, клік дає Переміщення чи підказку */
  ownTargets?: string[]
  onPickOwn?: (node: string) => void
  /** Ваша держава: у підказці показує, коли провінція стане вашою */
  me?: string
  /** Юніти, яких можна обрати для сапмува: підсвічуються на карті */
  pickableUnits?: string[]
  /** Адмін: будь-яка провінція (і море) клікається, навіть без підсвітки */
  onPickProvince?: (id: string) => void
  /** Підсвітити пульсом: id провінцій і юнітів (підказки навчання) */
  highlight?: string[]
  /** Туман війни: провінції, які гравець бачить (`visibleProvinces`). Решта затінюється. Без нього туману немає */
  visible?: ReadonlySet<string>
  /** Підсумок ходу: провінції, які обвести й показати. Новий `n` центрує карту знову, навіть на тих самих провінціях. `shift`: частка ширини, на яку цілі зсунуто праворуч */
  focus?: { provinces: string[]; n: number; shift?: number } | null
  /** Перегляд події: ефекти юнітів за id (удар, зникнення, поява) */
  fx?: Record<string, UnitFx>
  /** Без плавних переходів: щоб повернути дошку на початок події миттєво */
  instant?: boolean
  /** Початкова ділянка карти (напр. приклади в інструкції). Типово вся карта */
  initialBox?: Box
  /** Підказка над провінцією при наведенні (власник, ТЦК, юніт, хто може дійти) */
  tooltip?: boolean
  /** Приватні мітки гравця: малюються шпильками в точці підпису провінції */
  notes?: Note[]
  /** Провінція, чию мітку зараз змінюють: підсвічується */
  activeNote?: string | null
  onPinClick?: (province: string) => void
}

type ArrowType = Exclude<Order['type'], 'hold'>
const ARROW_TYPES: ArrowType[] = ['move', 'relocate', 'supportMove', 'supportHold', 'convoy']
const ARROW_COLORS = Object.fromEntries(ARROW_TYPES.map((k) => [k, ORDER_COLORS[k]])) as Record<ArrowType, string>
/** Затримка перед підказкою над провінцією, мс */
const TIP_DELAY = 400
/** Шпилька мітки з вістрям у (0,0) */
const PIN = 'M0 0C-3-8-10-12-10-19A10 10 0 0 1 10-19C10-12 3-8 0 0Z'
/** Крок масштабу кнопок «+» і «−» та клавіш */
const ZOOM_STEP = 1.5

/** Enter чи пробіл на сфокусованому елементі карти діє як клік */
const onActivate = (action: () => void) => (e: React.KeyboardEvent) => {
  if (e.key !== 'Enter' && e.key !== ' ') return
  e.preventDefault()
  action()
}
const TOKEN_R = 21
const CITY_SIZE = 76
const UNIT_SIZE = 74
/** Розмір солдатика й відстань між ними: 70% від попереднього (-30%) */
const SOLDIER_SIZE = 29.4

/** Зірка ЦС з центром у (0,0) */
export const STAR = (() => {
  const pts: string[] = []
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 4.2 : 10
    const a = (Math.PI / 5) * i - Math.PI / 2
    pts.push(`${(Math.cos(a) * r).toFixed(2)},${(Math.sin(a) * r).toFixed(2)}`)
  }
  return pts.join(' ')
})()

/** Де над картою лежить відкрите вікно чату, у частках видимої карти (SVG вписує карту по центру, тож з полями) */
function chatCover(svg: SVGSVGElement | null, aspect: number): Cover | null {
  const chat = svg?.parentElement?.querySelector('.chat-window')?.getBoundingClientRect()
  if (!svg || !chat) return null
  const r = svg.getBoundingClientRect()
  const w = Math.min(r.width, r.height * aspect)
  const h = w / aspect
  const x0 = r.left + (r.width - w) / 2
  const y0 = r.top + (r.height - h) / 2
  return { left: (chat.left - x0) / w, top: (chat.top - y0) / h, right: (chat.right - x0) / w, bottom: (chat.bottom - y0) / h }
}

/** Карта в SVG: провінції у кольорах власників, ЦС, підписи й юніти */
export function MapView({ map, view, state, orders = [], selected, onSelectUnit, targets = [], onPickTarget, ownTargets = [], onPickOwn, me, pickableUnits = [], onPickProvince, highlight = [], focus, fx, instant, initialBox, tooltip = false, visible, notes = [], activeNote, onPinClick }: Props) {
  useLang()
  const { legend } = useSettings()
  const { colourblind } = useA11y()
  // Режим дальтоніка: візерунок держави за її номером у списку держав карти
  const powerIds = Object.keys(view.powers)
  const patOf = (power: string | null | undefined, small = false): string | undefined => {
    const i = power ? powerIds.indexOf(power) : -1
    return colourblind && i >= 0 ? `url(#${small ? 'patm' : 'pat'}-${i})` : undefined
  }
  const ownerColor = (id: string): string | undefined => {
    const owner = state.owners[id]
    return owner ? view.powers[owner]?.color : undefined
  }
  // Кілька юнітів в одній провінції (союзники) зсуваємо вбік
  const placeOf = (u: (typeof state.units)[number]): [number, number] | null => {
    const g = view.geometry[provOf(u.at)]
    if (!g) return null
    const base = (u.type === 'fleet' ? fleetSpot(map, view, u) : armySpot(map, view, u)?.p) ?? g.unit
    const mates = state.units.filter((x) => provOf(x.at) === provOf(u.at))
    const dx = (mates.indexOf(u) - (mates.length - 1) / 2) * 40
    return [base[0] + dx, base[1]]
  }
  const unitPos = (id: string): [number, number] | null => {
    const u = state.units.find((x) => x.id === id)
    return u ? placeOf(u) : null
  }
  const provPos = (id: string): [number, number] | null => view.geometry[provOf(id)]?.unit ?? null
  // Сапмув веде до середини стрілки мува підтримуваного, якщо вона відома, інакше до самого юніта
  const supportEnd = (targetId: string): [number, number] | null => {
    const tp = unitPos(targetId)
    const mv = orders.find((x) => x.unit === targetId && (x.type === 'move' || x.type === 'relocate'))
    const dest = mv && (mv.type === 'move' || mv.type === 'relocate') ? provPos(mv.to) : null
    return tp && dest ? [(tp[0] + dest[0]) / 2, (tp[1] + dest[1]) / 2] : tp
  }
  const lines = orders.flatMap((o) => {
    if (o.type === 'hold') return []
    const from = unitPos(o.unit)
    let to: [number, number] | null
    if (o.type === 'move' || o.type === 'relocate') to = provPos(o.to)
    else if (o.type === 'supportMove') to = supportEnd(o.target)
    else to = unitPos(o.type === 'convoy' ? o.army : o.target)
    if (!from || !to) return []
    // Обрізаємо лінію, щоб вона не залазила під жетони
    const dx = to[0] - from[0]
    const dy = to[1] - from[1]
    const len = Math.hypot(dx, dy) || 1
    const pad = TOKEN_R + 4
    const a: [number, number] = [from[0] + (dx / len) * pad, from[1] + (dy / len) * pad]
    const b: [number, number] = [to[0] - (dx / len) * pad, to[1] - (dy / len) * pad]
    return [{ key: `${o.type}-${o.unit}`, type: o.type, from: a, to: b, color: ARROW_COLORS[o.type] }]
  })
  const provinces = Object.values(map.provinces)
  const coast = useMemo(() => coastPath(map, view), [map, view])
  const farCoast = useMemo(() => coastPath(map, view, 7), [map, view])
  const borders = useMemo(() => nationalBorders(map, view, state.owners), [map, view, state.owners])
  const provName = (id: string) => (map.provinces[provOf(id)] ? provinceName(map.provinces[provOf(id)]!) : id)

  const full: Box = { x: 0, y: 0, w: view.width, h: view.height }
  const [box, setBox] = useState<Box>(initialBox ?? full)
  const drag = useRef<{ id: number; sx: number; sy: number; box: Box; moved: boolean } | null>(null)
  const justDragged = useRef(false)
  const zoomed = box.w < full.w

  const svgRef = useRef<SVGSVGElement>(null)
  const focusGeometry = (focus?.provinces ?? []).map((id) => view.geometry[provOf(id)]).filter((g) => !!g)
  useEffect(() => {
    const points = (focus?.provinces ?? []).flatMap((id) => { const g = view.geometry[provOf(id)]; return g ? [g.label] : [] })
    if (!points.length) return
    const [only] = points
    // «Показати на карті»: точку не має затулити відкритий чат. Перегляд події має свою панель і свій зсув
    if (only && points.length === 1 && focus?.shift === undefined) {
      const cover = chatCover(svgRef.current, view.width / view.height)
      setBox((b) => fitClear(b, full, only, cover))
    } else setBox((b) => fitPoints(b, full, points, focus?.shift))
  }, [focus?.n])
  // Підказка над провінцією: з'являється після паузи, ховається при русі мишки з кнопкою, виході й масштабуванні
  const hov = useRef<{ id: string | null; x: number; y: number; timer?: number }>({ id: null, x: 0, y: 0 })
  const [tip, setTip] = useState<{ id: string; x: number; y: number } | null>(null)
  useEffect(() => () => window.clearTimeout(hov.current.timer), [])
  const hideTip = () => {
    window.clearTimeout(hov.current.timer)
    hov.current.id = null
    setTip(null)
  }
  /** Провінція під елементом: сама, чи та, де стоїть юніт */
  const provAt = (target: EventTarget): string | null => {
    const el = (target as Element).closest?.('[data-prov],[data-unit]')
    if (!el) return null
    const id = el.getAttribute('data-prov')
    if (id) return id
    const u = state.units.find((x) => x.id === el.getAttribute('data-unit'))
    return u ? provOf(u.at) : null
  }
  const trackHover = (e: React.PointerEvent) => {
    const h = hov.current
    const id = e.pointerType === 'touch' || e.buttons !== 0 ? null : provAt(e.target)
    if (!id) return hideTip()
    h.x = e.clientX
    h.y = e.clientY
    if (h.id === id) return
    window.clearTimeout(h.timer)
    h.id = id
    setTip(null)
    h.timer = window.setTimeout(() => setTip({ id, x: h.x, y: h.y }), TIP_DELAY)
  }
  // З клавіатури підказка з'являється разом з фокусом на юніті чи клітинці
  const onFocus = (e: React.FocusEvent<SVGSVGElement>) => {
    if (!tooltip || e.target === e.currentTarget || !(e.target as Element).matches(':focus-visible')) return
    const id = provAt(e.target)
    const r = (e.target as Element).getBoundingClientRect()
    if (id) setTip({ id, x: r.left + r.width / 2, y: r.top + r.height / 2 })
  }

  const toMap = (svg: SVGSVGElement, cx: number, cy: number): [number, number] => {
    const m = svg.getScreenCTM()
    if (!m) return [box.x, box.y]
    const p = new DOMPoint(cx, cy).matrixTransform(m.inverse())
    return [p.x, p.y]
  }
  const zoomCenter = (factor: number) => setBox((b) => zoomAt(b, full, [b.x + b.w / 2, b.y + b.h / 2], factor))
  const onKeyDown = (e: React.KeyboardEvent<SVGSVGElement>) => {
    if (e.target !== e.currentTarget) return
    const step = box.w * 0.15
    const pan: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }
    if (e.key === '+' || e.key === '=') zoomCenter(ZOOM_STEP)
    else if (e.key === '-') zoomCenter(1 / ZOOM_STEP)
    else if (e.key === '0') setBox(full)
    else if (pan[e.key]) setBox(panBox(box, full, ...pan[e.key]!))
    else return
    e.preventDefault()
  }
  const onWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    hideTip()
    // Точку й силу беремо одразу: у функції setBox подія вже неактуальна (currentTarget стає null)
    const at = toMap(e.currentTarget, e.clientX, e.clientY)
    const factor = Math.exp(-e.deltaY * 0.0015)
    setBox((b) => zoomAt(b, full, at, factor))
  }
  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    hideTip()
    if (e.button !== 0) return
    drag.current = { id: e.pointerId, sx: e.clientX, sy: e.clientY, box, moved: false }
    justDragged.current = false
  }
  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (tooltip) trackHover(e)
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    const dx = e.clientX - d.sx
    const dy = e.clientY - d.sy
    if (!d.moved) {
      if (Math.hypot(dx, dy) <= DRAG_THRESHOLD) return
      d.moved = true
      e.currentTarget.setPointerCapture(e.pointerId)
    }
    const scale = e.currentTarget.getScreenCTM()?.a || 1 // пікселів екрана на одиницю карти
    setBox(panBox(d.box, full, -dx / scale, -dy / scale))
  }
  const onPointerEnd = (e: React.PointerEvent<SVGSVGElement>) => {
    if (drag.current?.moved) justDragged.current = true
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
    drag.current = null
  }
  // Після перетягування клік не має ставити наказ
  const onClickCapture = (e: React.MouseEvent) => {
    if (!justDragged.current) return
    justDragged.current = false
    e.stopPropagation()
  }

  return (
    <>
    <svg ref={svgRef} className={instant ? 'instant' : undefined} viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`} role="group" tabIndex={0} onKeyDown={onKeyDown} aria-label={t('map.keys')}
      style={{ fontFamily: 'Georgia, Cambria, serif', touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none', cursor: drag.current?.moved ? 'grabbing' : undefined }}
      onWheel={onWheel} onPointerDown={onPointerDown} onPointerLeave={tooltip ? hideTip : undefined} onFocus={onFocus} onBlur={tooltip ? hideTip : undefined} onPointerMove={onPointerMove} onPointerUp={onPointerEnd} onPointerCancel={onPointerEnd}
      onClickCapture={onClickCapture}>
      <defs>
        <pattern id="paper" width="6" height="6" patternUnits="userSpaceOnUse">
          <circle cx="1" cy="1" r="0.6" fill="#7a6440" fillOpacity="0.12" />
          <circle cx="4" cy="4" r="0.5" fill="#7a6440" fillOpacity="0.08" />
        </pattern>
        <pattern id="fogHatch" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="9" height="9" fill="#1d2433" fillOpacity="0.3" />
          <line x1="0" y1="0" x2="0" y2="9" stroke="#0f1420" strokeOpacity="0.28" strokeWidth="2.5" />
        </pattern>
        <radialGradient id="vignette" cx="0.5" cy="0.5" r="0.75">
          <stop offset="0.62" stopColor="#3a2a10" stopOpacity="0" />
          <stop offset="1" stopColor="#3a2a10" stopOpacity="0.3" />
        </radialGradient>
        <filter id="shadow" x="-50%" y="-50%" width="200%" height="200%">
          <feDropShadow dx="0" dy="2.5" stdDeviation="2.5" floodColor="#000" floodOpacity="0.45" />
        </filter>
        {/* Тонування білих частин 3D моделей кольором держави (темні деталі лишаються темними) */}
        {Object.entries(view.powers).map(([id, look]) => (
          <filter key={id} id={`tint-${id}`} colorInterpolationFilters="sRGB">
            <feFlood floodColor={look.color} result="c" />
            <feComposite in="c" in2="SourceAlpha" operator="in" result="cc" />
            <feBlend in="SourceGraphic" in2="cc" mode="multiply" result="m" />
            <feComponentTransfer in="m">
              <feFuncR type="linear" slope="1.4" />
              <feFuncG type="linear" slope="1.4" />
              <feFuncB type="linear" slope="1.4" />
            </feComponentTransfer>
          </filter>
        ))}
        {colourblind && powerIds.map((id, i) => (
          <g key={`pat-${id}`}>
            <PatternDef id={`pat-${i}`} index={i} />
            <PatternDef id={`patm-${i}`} index={i} scale={SMALL_PATTERN_SCALE} />
          </g>
        ))}
        {Object.entries(ARROW_COLORS).map(([k, c]) => (
          <marker key={k} id={`arrow-${k}`} markerWidth="5" markerHeight="5" refX="3.2" refY="2.5" orient="auto" markerUnits="strokeWidth">
            <path d="M0 0L5 2.5L0 5Z" fill={c} />
          </marker>
        ))}
      </defs>

      {/* Море */}
      <rect width={view.width} height={view.height} fill={SEA} />
      <Waterlines coast={coast} farCoast={farCoast} width={view.width} height={view.height} />
      <CompassRose mapId={map.id} />
      {/* Море під сушею: ловить наведення для підказки */}
      {tooltip && provinces.filter((p) => p.type === 'water').map((p) => {
        const g = view.geometry[p.id]
        return g ? <path key={p.id} data-prov={p.id} d={g.path} fill="transparent" pointerEvents="fill" /> : null
      })}

      {/* Суходіл */}
      {provinces.filter((p) => p.type !== 'water').map((p) => {
        const g = view.geometry[p.id]
        if (!g) return null
        const c = ownerColor(p.id)
        return (
          <g key={p.id} data-prov={p.id}>
            <path d={g.path} fill={p.impassable ? IMPASSABLE : NEUTRAL} />
            {/* завжди в DOM, щоб перефарбування згасало плавно (CSS-перехід) */}
            <path className="owner-fill" d={g.path} style={{ fill: c ?? NEUTRAL, fillOpacity: c ? 0.78 : 0 }} />
            {patOf(state.owners[p.id]) && <path d={g.path} fill={patOf(state.owners[p.id])} pointerEvents="none" />}
            <path d={g.path} fill="url(#paper)" />
            <path d={g.path} fill="none" stroke={INK} strokeOpacity={0.5} strokeWidth={1.2} strokeDasharray="5 3" />
          </g>
        )
      })}
      {/* Державні кордони суцільною лінією поверх пунктирних меж провінцій */}
      <path d={borders} fill="none" stroke={INK} strokeOpacity={0.85} strokeWidth={3} strokeLinecap="round" pointerEvents="none" />
      {/* Межі морських зон */}
      {provinces.filter((p) => p.type === 'water').map((p) => {
        const g = view.geometry[p.id]
        return g ? <path key={p.id} d={g.path} fill="none" stroke="#2f4a52" strokeOpacity={0.45} strokeWidth={1.2} strokeDasharray="2 5" /> : null
      })}
      <rect width={view.width} height={view.height} fill="url(#vignette)" pointerEvents="none" />
      <ChartFrame width={view.width} height={view.height} />

      {/* Туман війни: затінюємо провінції поза зором */}
      {visible && provinces.filter((p) => !visible.has(p.id)).map((p) => {
        const g = view.geometry[p.id]
        return g ? <path key={p.id} className="fog-veil" d={g.path} fill="url(#fogHatch)" /> : null
      })}

      {/* Адмін: клік по будь-якій провінції */}
      {onPickProvince && provinces.map((p) => {
        const g = view.geometry[p.id]
        return g ? (
          <path key={p.id} className="pick" data-prov={p.id} d={g.path} fill="transparent" pointerEvents="fill" role="button" tabIndex={0}
            aria-label={t('map.pickProvince', { name: provinceName(p) })} style={{ cursor: 'pointer' }}
            onClick={() => onPickProvince(p.id)} onKeyDown={onActivate(() => onPickProvince(p.id))} />
        ) : null
      })}

      {/* Куди можна піти: клік ставить наказ */}
      {[...new Map(targets.map((n) => [provOf(n), n])).values()].map((n) => {
        const g = view.geometry[provOf(n)]
        return g ? (
          <path key={n} className="target" data-prov={provOf(n)} d={g.path} fill="#f0d488" fillOpacity={0.28} stroke="#f0d488" strokeWidth={3} strokeDasharray="8 5"
            role="button" tabIndex={0} aria-label={t('map.moveTo', { name: provName(n) })}
            style={{ cursor: 'pointer' }} onClick={() => onPickTarget?.(n)} onKeyDown={onActivate(() => onPickTarget?.(n))} />
        ) : null
      })}

      {[...new Map(ownTargets.map((n) => [provOf(n), n])).values()].map((n) => {
        const g = view.geometry[provOf(n)]
        return g ? (
          <path key={`own-${n}`} className="target own" data-prov={provOf(n)} d={g.path} fill="#8fb4e8" fillOpacity={0.22} stroke="#8fb4e8" strokeWidth={3} strokeDasharray="3 6"
            role="button" tabIndex={0} aria-label={t('map.ownProvince', { name: provName(n) })}
            style={{ cursor: 'pointer' }} onClick={() => onPickOwn?.(n)} onKeyDown={onActivate(() => onPickOwn?.(n))} />
        ) : null
      })}

      {/* Підказка навчання: пульсуючий контур провінції */}
      {highlight.map((id) => {
        const g = view.geometry[id]
        return g ? <path key={`hl-${id}`} className="hl" d={g.path} fill="#fff6c8" fillOpacity={0.18} stroke="#ffe27a" strokeWidth={5} pointerEvents="none" /> : null
      })}
      {/* Підсумок ходу: обведена провінція */}
      {focusGeometry.map((g, i) => <path key={`${focus?.n}-${i}`} className="focus-province" d={g!.path} fill="none" stroke="#f0d488" strokeWidth={5} strokeLinejoin="round" pointerEvents="none" />)}

      {/* Підписи та ЦС */}
      {provinces.map((p) => {
        const g = view.geometry[p.id]
        if (!g) return null
        const sea = p.type === 'water'
        if (sea && !zoomed) return null
        const owned = !!ownerColor(p.id)
        const lab = fitLabel(p, g.fs ?? 15, g.tl)
        return (
          <g key={p.id} pointerEvents="none">
            <text x={g.label[0]} y={g.label[1]} dy="0.34em" textAnchor="middle" fontSize={lab.fs} fontFamily="'Forum', Georgia, Cambria, serif"
              transform={g.rot ? `rotate(${g.rot} ${g.label[0]} ${g.label[1]})` : undefined}
              textLength={lab.tl} lengthAdjust="spacing" fill={sea ? '#22383f' : LABEL_INK} fillOpacity={sea ? 0.85 : 0.95}
              style={owned ? { paintOrder: 'stroke', stroke: 'rgba(244,234,205,0.5)', strokeWidth: 3, strokeLinejoin: 'round' } : undefined}>
              {lab.text}
            </text>
            {p.supplyCenter && (
              <g transform={`translate(${g.sc[0]} ${g.sc[1]})`}>
                <image href={cityImage(p.id)} x={-CITY_SIZE / 2} y={-CITY_SIZE * 0.62} width={CITY_SIZE} height={CITY_SIZE} />
                <g transform={`translate(${CITY_SIZE * 0.3} ${-CITY_SIZE * 0.45}) scale(0.9)`} filter="url(#shadow)">
                  <circle r={13} fill="#f7efd8" stroke={INK} strokeWidth={1.5} />
                  <polygon className="owner-fill" points={STAR} style={{ fill: ownerColor(p.id) ?? '#b9a57a' }} stroke={INK} strokeWidth={1} strokeLinejoin="round" />
                  {patOf(state.owners[p.id], true) && <polygon points={STAR} fill={patOf(state.owners[p.id], true)} />}
                </g>
              </g>
            )}
          </g>
        )
      })}

      {/* Приватні мітки гравця */}
      {activeNote && view.geometry[activeNote] && (
        <path d={view.geometry[activeNote].path} fill="none" stroke="#f0d488" strokeWidth={4} strokeDasharray="10 6" pointerEvents="none" />
      )}
      {notes.map((n) => {
        const g = view.geometry[n.prov]
        if (!g) return null
        const open = () => onPinClick?.(n.prov)
        return (
          <g key={n.prov} className="note-pin" data-prov={n.prov} transform={`translate(${g.label[0]} ${g.label[1] - 4}) scale(${activeNote === n.prov ? 1.7 : 1.3})`}
            role={onPinClick ? 'button' : undefined} tabIndex={onPinClick ? 0 : undefined} aria-label={t('notes.pin', { name: provName(n.prov), text: safe(n.text) })}
            style={{ cursor: onPinClick ? 'pointer' : undefined }} onClick={open} onKeyDown={onActivate(open)}>
            <path d={PIN} fill="#c0392b" stroke="#fff" strokeWidth={1.6} strokeLinejoin="round" filter="url(#shadow)" />
            <circle cy={-19} r={3.6} fill="#fff" />
          </g>
        )
      })}

      {/* Стрілки наказів */}
      {lines.map((l) => (
        <g key={l.key}>
          <line x1={l.from[0]} y1={l.from[1]} x2={l.to[0]} y2={l.to[1]} stroke="#1a1a1a" strokeOpacity={0.35} strokeWidth={8} strokeLinecap="round" />
          <line x1={l.from[0]} y1={l.from[1]} x2={l.to[0]} y2={l.to[1]} stroke={l.color} strokeWidth={5} strokeLinecap="round"
            strokeDasharray={l.type === 'supportMove' || l.type === 'supportHold' || l.type === 'convoy' ? '10 7' : undefined}
            markerEnd={l.type === 'supportHold' ? undefined : `url(#arrow-${l.type})`} />
        </g>
      ))}

      {/* Флот у порту стоїть у воді, тож тонка пунктирна лінія веде від нього до міста порту */}
      {state.units.map((u) => {
        if (u.type !== 'fleet' || map.provinces[provOf(u.at)]?.type === 'water') return null
        const pos = placeOf(u)
        const city = view.geometry[provOf(u.at)]?.sc
        if (!pos || !city || Math.hypot(pos[0] - city[0], pos[1] - city[1]) < 30) return null
        return <line key={`port-${u.id}`} className="port-link" x1={city[0]} y1={city[1]} x2={pos[0]} y2={pos[1]} stroke={view.powers[u.owner]?.color ?? '#888'}
          strokeWidth={2} strokeDasharray="5 4" strokeOpacity={0.85} pointerEvents="none" />
      })}

      {/* Юніти */}
      {state.units.map((u) => {
        const pos = placeOf(u)
        if (!pos) return null
        const color = view.powers[u.owner]?.color ?? '#888'
        const isSel = selected === u.id
        const name = `${unitName(u)}, ${powerName(view.powers[u.owner], u.owner)}, ${provName(u.at)}`
        const pick = () => onSelectUnit?.(u.id)
        const k = u.type === 'army' ? (armySpot(map, view, u)?.scale ?? 1) : 1
        const shape = u.type === 'army'
          ? { cx: 0, cy: -4 * k, rx: 36 * k, ry: 33 * k }
          : { cx: 0, cy: -16, rx: 42, ry: 38 }
        return (
          <g key={u.id} className={`unit${isSel ? ' selected' : ''}`} transform={`translate(${pos[0]} ${pos[1]})`} style={{ transform: `translate(${pos[0]}px, ${pos[1]}px)` }} data-unit={u.id}
            role={onSelectUnit ? 'button' : undefined} tabIndex={onSelectUnit ? 0 : undefined} aria-label={name} aria-pressed={onSelectUnit ? isSel : undefined}
            onClick={pick} onKeyDown={onActivate(pick)}>
            {!tooltip && <title>{name}</title>}
            {/* Рамка вибору, підсвітка й клікабельна зона збігаються із силуетом значка */}
            <ellipse className="focus-ring" {...shape} fill="none" stroke="#8ec5ff" strokeWidth={5} />
            {isSel && <ellipse className="halo" {...shape} fill="none" stroke="#f0d488" strokeWidth={4} />}
            {highlight.includes(u.id) && <ellipse className="hl" {...shape} fill="#fff6c8" fillOpacity={0.25} stroke="#ffe27a" strokeWidth={5} pointerEvents="none" />}
            {pickableUnits.includes(u.id) && <ellipse className="halo" {...shape} fill="#e6c200" fillOpacity={0.25} stroke="#e6c200" strokeWidth={4} strokeDasharray="6 4" />}
            <ellipse className="hit" {...shape} fill="transparent" />
            <g className={`token${fx?.[u.id] ? ` fx-${fx[u.id]}` : ''}`} pointerEvents="none">
              {u.type === 'army' ? (
                <g transform={`scale(${k})`}>
                  <ellipse cy={13} rx={TOKEN_R + 8} ry={15} fill="#000" fillOpacity={0.25} />
                  <ellipse cy={12} rx={TOKEN_R + 5} ry={12} fill={color} fillOpacity={0.85} stroke="#f7efd8" strokeWidth={2.5} />
                  {patOf(u.owner, true) && <ellipse cy={12} rx={TOKEN_R + 5} ry={12} fill={patOf(u.owner, true)} />}
                  {/* Загін із шести солдатиків трикутником, вістрям до найближчої чужої країни */}
                  {squadSlots(facingOf(map, view, state, u)).map(([sx, sy], i) => (
                    <image key={i} href={soldierImg} x={sx - SOLDIER_SIZE / 2} y={sy * 0.7 - SOLDIER_SIZE * 0.78 + 6} width={SOLDIER_SIZE} height={SOLDIER_SIZE}
                      filter={`url(#tint-${u.owner})`} />
                  ))}
                </g>
              ) : (
                <>
                  <ellipse cy={14} rx={TOKEN_R + 6} ry={10} fill="#000" fillOpacity={0.3} />
                  <ellipse cy={13} rx={TOKEN_R + 3} ry={8} fill={color} stroke="#f7efd8" strokeWidth={2.5} />
                  {patOf(u.owner, true) && <ellipse cy={13} rx={TOKEN_R + 3} ry={8} fill={patOf(u.owner, true)} />}
                  <image href={fleetImg} x={-UNIT_SIZE / 2} y={-UNIT_SIZE * 0.72} width={UNIT_SIZE} height={UNIT_SIZE} filter={`url(#tint-${u.owner})`} />
                </>
              )}
            </g>
          </g>
        )
      })}
    </svg>
    <div className="map-zoom" role="group" aria-label={t('map.zoom')}>
      <button type="button" onClick={() => zoomCenter(ZOOM_STEP)} disabled={box.w <= full.w / MAX_ZOOM + 0.5} aria-label={t('map.zoomIn')} title={`${t('map.zoomIn')} (+)`}><Plus {...ICON} /></button>
      <button type="button" onClick={() => zoomCenter(1 / ZOOM_STEP)} disabled={!zoomed} aria-label={t('map.zoomOut')} title={`${t('map.zoomOut')} (−)`}><Minus {...ICON} /></button>
      <button type="button" onClick={() => setBox(full)} disabled={!zoomed} aria-label={t('map.resetZoom')} title={`${t('map.resetZoom')} (0)`}><Maximize {...ICON} /></button>
    </div>
    {tooltip && tip && (() => {
      const info = provinceInfo(map, state, tip.id, visible ? (id) => visible.has(id) : undefined)
      return info ? <ProvinceTip info={info} view={view} x={tip.x} y={tip.y} note={notes.find((n) => n.prov === tip.id)?.text}
        paintTurn={me && willBecomeMine(map, state, tip.id, me, (a, b) => areFriends(state, a, b)) ? nextPaintTurn(state) : undefined} /> : null
    })()}
    {legend && orders.some((o) => o.type !== 'hold') && (
      <ul className="map-legend" aria-label={t('map.legend')}>
        {ARROW_TYPES.map((k) => (
          <li key={k}><svg width="22" height="8" aria-hidden="true"><line x1="1" y1="4" x2="21" y2="4" stroke={ARROW_COLORS[k]} strokeWidth="4" strokeLinecap="round"
            strokeDasharray={k === 'move' || k === 'relocate' ? undefined : '5 3'} /></svg>{t(`order.type.${k}`)}</li>
        ))}
      </ul>
    )}
    </>
  )
}
