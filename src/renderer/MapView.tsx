import type { GameMap, GameState, Order } from '../core'
import { provOf } from '../core'
import type { MapView as View } from './mapData'

const NEUTRAL = '#e8dcb8'
const WATER = '#a9c4de'

interface Props {
  map: GameMap
  view: View
  state: GameState
  /** Чернетка наказів для малювання стрілок */
  orders?: Order[]
  selected?: string | null
  onSelectUnit?: (id: string) => void
}

const ARROW_COLORS = { move: '#d22', relocate: '#e8832a', supportMove: '#e6c200', supportHold: '#2a2', convoy: '#27c' } as const

/** Карта в SVG: провінції у кольорах власників, ЦС, підписи й юніти */
export function MapView({ map, view, state, orders = [], selected, onSelectUnit }: Props) {
  const colorOf = (id: string): string => {
    const p = map.provinces[id]
    if (p?.type === 'water') return WATER
    const owner = state.owners[id]
    return (owner && view.powers[owner]?.color) || NEUTRAL
  }
  // Кілька юнітів в одній провінції (союзники) зсуваємо вбік
  const placeOf = (u: (typeof state.units)[number]): [number, number] | null => {
    const g = view.geometry[provOf(u.at)]
    if (!g) return null
    const mates = state.units.filter((x) => provOf(x.at) === provOf(u.at))
    const dx = (mates.indexOf(u) - (mates.length - 1) / 2) * 30
    return [g.unit[0] + dx, g.unit[1]]
  }
  const unitPos = (id: string): [number, number] | null => {
    const u = state.units.find((x) => x.id === id)
    return u ? placeOf(u) : null
  }
  const provPos = (id: string): [number, number] | null => view.geometry[provOf(id)]?.unit ?? null
  const lines = orders.flatMap((o) => {
    if (o.type === 'hold') return []
    const from = unitPos(o.unit)
    const to = o.type === 'move' || o.type === 'relocate' || o.type === 'supportMove' ? provPos(o.to) : unitPos(o.type === 'convoy' ? o.army : o.target)
    return from && to ? [{ key: `${o.type}-${o.unit}`, from, to, color: ARROW_COLORS[o.type] }] : []
  })
  return (
    <svg viewBox={`0 0 ${view.width} ${view.height}`} width="100%" role="img" aria-label="Карта">
      {Object.values(map.provinces).map((p) => {
        const g = view.geometry[p.id]
        if (!g) return null
        return (
          <g key={p.id}>
            <path d={g.path} fill={colorOf(p.id)} stroke="#333" strokeWidth={2} />
            <text x={g.label[0]} y={g.label[1]} textAnchor="middle" fontSize={13} fill="#222">
              {p.name}
            </text>
            {p.supplyCenter && <circle cx={g.sc[0]} cy={g.sc[1]} r={7} fill="#fff" stroke="#222" strokeWidth={2} />}
          </g>
        )
      })}
      <defs>
        {Object.entries(ARROW_COLORS).map(([k, c]) => (
          <marker key={k} id={`arrow-${k}`} markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto">
            <path d="M0 0L8 4L0 8Z" fill={c} />
          </marker>
        ))}
      </defs>
      {lines.map((l) => (
        <line key={l.key} x1={l.from[0]} y1={l.from[1]} x2={l.to[0]} y2={l.to[1]} stroke={l.color} strokeWidth={4}
          markerEnd={`url(#arrow-${l.key.split('-')[0]})`} />
      ))}
      {state.units.map((u) => {
        const pos = placeOf(u)
        if (!pos) return null
        return (
          <g key={u.id} transform={`translate(${pos[0]} ${pos[1]})`} data-unit={u.id} style={{ cursor: 'pointer' }}
            onClick={() => onSelectUnit?.(u.id)}>
            <circle r={18} fill={view.powers[u.owner]?.color ?? '#888'} stroke={selected === u.id ? '#fff' : '#111'} strokeWidth={selected === u.id ? 5 : 3} />
            <text textAnchor="middle" dy="0.35em" fontSize={16} fontWeight="bold" fill="#fff">
              {u.type === 'army' ? 'A' : 'Ф'}
            </text>
          </g>
        )
      })}
    </svg>
  )
}
