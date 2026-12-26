import type { GameMap, Unit, UnitType } from '../core'
import { idleFrame, useIdleTick } from './idle'
import { FRAMES, nationOf, unitSheet } from './unitArt'
import { squadSlots } from './unitSpots'

/** Розмір кадру у власних одиницях смуги: на стільки смуга зсувається, щоб показати наступний кадр (марш у game.css) */
const CELL = 100
/** Розмір значків на карті. Солдатик у кадрі має поля для кроку й гвинтівки, тож кадр більший за нього */
const SOLDIER_SIZE = 40
const SHIP_SIZE = 84

const sheetId = (type: UnitType, power: string): string => `sheet-${type}-${power}`

/** Смуги кадрів у defs: картинка лежить у документі один раз, скільки б солдатиків її не показувало (важливо й для GIF) */
export function UnitSheets({ map, units }: { map: GameMap; units: Unit[] }) {
  const used = new Map(units.map((u) => [sheetId(u.type, u.owner), u]))
  return [...used].map(([id, u]) => (
    <image key={id} id={id} href={unitSheet(u.type, nationOf(u.owner, map.powers))} width={CELL * FRAMES} height={CELL} />
  ))
}

/** Фільтр держави: сірі деталі моделі тонує її кольором, а «теплі» (шкіра, дерево, золото, хакі, червоне) лишає як є */
export function TintFilter({ id, color }: { id: string; color: string }) {
  return (
    <filter id={id} filterUnits="userSpaceOnUse" x={-60} y={-80} width={120} height={120} colorInterpolationFilters="sRGB">
      <feFlood floodColor={color} result="c" />
      <feComposite in="c" in2="SourceAlpha" operator="in" result="cc" />
      <feBlend in="SourceGraphic" in2="cc" mode="multiply" result="m" />
      <feComponentTransfer in="m" result="tinted">
        <feFuncR type="linear" slope="1.4" />
        <feFuncG type="linear" slope="1.4" />
        <feFuncB type="linear" slope="1.4" />
      </feComponentTransfer>
      {/* Непрозорість маски = 14 × (червоний − синій): нуль для сірого, одиниця для теплих кольорів */}
      <feColorMatrix in="SourceGraphic" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  14 0 -14 0 0" result="warm" />
      <feComposite in="SourceGraphic" in2="warm" operator="in" result="own" />
      <feMerge>
        <feMergeNode in="tinted" />
        <feMergeNode in="own" />
      </feMerge>
    </filter>
  )
}

/** Один солдатик чи корабель: вікно на один кадр смуги. `frame` це кадр спокою, а в дорозі його перекриває марш із CSS */
function Sprite({ type, power, size, foot, left, frame }: { type: UnitType; power: string; size: number; foot: number; left: boolean; frame: number }) {
  return (
    <g className={`facing ${type}`} transform={left ? 'scale(-1 1)' : undefined}>
      <svg x={-size / 2} y={-size * foot} width={size} height={size} viewBox={`0 0 ${CELL} ${CELL}`}>
        <use className="frames" href={`#${sheetId(type, power)}`} transform={`translate(${-CELL * frame} 0)`} />
      </svg>
    </g>
  )
}

/** Сталий зсув у часі для юніта, у поділках спокою, щоб юніти не рухались хором */
const phaseOf = (id: string): number => [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 997, 0) % 16

/** Загін із шести солдатиків трикутником; `angle` це куди він дивиться */
export function SquadMark({ unit, angle }: { unit: Unit; angle: number }) {
  const tick = useIdleTick()
  const phase = phaseOf(unit.id)
  return (
    <g filter={`url(#tint-${unit.owner})`}>
      {squadSlots(angle).map(([x, y], i) => (
        <g key={i} transform={`translate(${x} ${y * 0.7 + 8})`}>
          <Sprite type="army" power={unit.owner} size={SOLDIER_SIZE} foot={0.86} left={Math.cos(angle) < 0} frame={idleFrame('army', tick, phase + i * 5)} />
        </g>
      ))}
    </g>
  )
}

export function ShipMark({ unit }: { unit: Unit }) {
  const tick = useIdleTick()
  return (
    <g filter={`url(#tint-${unit.owner})`}>
      <Sprite type="fleet" power={unit.owner} size={SHIP_SIZE} foot={0.56} left={false} frame={idleFrame('fleet', tick, phaseOf(unit.id))} />
    </g>
  )
}

/**
 * Поки юніт переходить у нову провінцію, позначає його `data-moving`, а напрям пише в `data-heading` (CSS вмикає марш і хід корабля).
 * Стан беремо із самого CSS-переходу, тож він точно збігається з рухом, а без анімацій нічого не вмикається.
 */
export function trackMarch(e: React.TransitionEvent<SVGGElement>): void {
  const el = e.currentTarget
  // propertyName беремо з рідної події: у transitionrun React його не передає
  if (e.target !== el || e.nativeEvent.propertyName !== 'transform') return
  const moving = el.getAnimations().some((a) => a instanceof CSSTransition && a.transitionProperty === 'transform' && a.playState === 'running')
  if (moving) {
    const dx = new DOMMatrix(el.style.transform).e - new DOMMatrix(getComputedStyle(el).transform).e
    if (Math.abs(dx) > 1) el.dataset.heading = dx < 0 ? 'left' : 'right'
  }
  el.toggleAttribute('data-moving', moving)
}

