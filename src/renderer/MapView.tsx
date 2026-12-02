import type { GameMap, GameState, Order } from '../core'
import { provOf } from '../core'
import type { MapView as View } from './mapData'

const NEUTRAL = '#cdbf94'
const WATER = '#2a4a6b'

interface Props {
  map: GameMap
  view: View
  state: GameState
  /** Чернетка наказів для малювання стрілок */
  orders?: Order[]
  selected?: string | null
  onSelectUnit?: (id: string) => void
}

const ARROW_COLORS = { move: '#ff4d4d', relocate: '#ff9d3a', supportMove: '#ffd43b', supportHold: '#4cd964', convoy: '#4da6ff' } as const

// Зірка для ЦС (5 променів, радіус 9) та прості іконки юнітів (центровані в 0,0)
const STAR = 'M0 -9L2.6 -3.2L8.6 -2.8L4.1 1.4L5.3 7.3L0 4.2L-5.3 7.3L-4.1 1.4L-8.6 -2.8L-2.6 -3.2Z'
const ARMY_ICON = 'M0 -11L9 -7V1C9 6 5 9.5 0 11C-5 9.5 -9 6 -9 1V-7ZM0 -7.5L-5.5 -5V1C-5.5 4 -3 6.5 0 7.5C3 6.5 5.5 4 5.5 1V-5Z'
const FLEET_ICON = 'M-1 -11H1V-7H5V-5H1V1H8C8 5 4.5 8.5 0 8.5C-4.5 8.5 -8 5 -8 1H-1V-5H-5V-7H-1Z'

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
            <path d={g.path} fill={colorOf(p.id)} stroke="#0d1117" strokeWidth={2} strokeLinejoin="round" opacity={p.type === 'water' ? 1 : 0.92} />
            {p.type === 'water' && <path d={g.path} fill="url(#waves)" pointerEvents="none" />}
            <text x={g.label[0]} y={g.label[1]} textAnchor="middle" fontSize={12} fontWeight={600} letterSpacing={0.3}
              fill={p.type === 'water' ? '#a9c4de' : '#10141b'} fillOpacity={0.85} pointerEvents="none">
              {p.name}
            </text>
            {p.supplyCenter && (
              <path transform={`translate(${g.sc[0]} ${g.sc[1]})`} d={STAR} fill="#fff6d6" stroke="#1a1405" strokeWidth={1.5} strokeLinejoin="round" />
            )}
          </g>
        )
      })}
      <defs>
        <pattern id="waves" width="28" height="14" patternUnits="userSpaceOnUse">
          <path d="M0 7 Q7 0 14 7 T28 7" fill="none" stroke="#ffffff" strokeOpacity="0.07" strokeWidth="1.5" />
        </pattern>
        <filter id="shadow" x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="0" dy="2" stdDeviation="2" floodColor="#000" floodOpacity="0.55" />
        </filter>
        {Object.entries(ARROW_COLORS).map(([k, c]) => (
          <marker key={k} id={`arrow-${k}`} markerWidth="6" markerHeight="6" refX="4" refY="3" orient="auto">
            <path d="M0 0L6 3L0 6Z" fill={c} />
          </marker>
        ))}
      </defs>
      {lines.map((l) => (
        <line key={l.key} x1={l.from[0]} y1={l.from[1]} x2={l.to[0]} y2={l.to[1]} stroke={l.color} strokeWidth={4}
          strokeLinecap="round" strokeOpacity={0.9} filter="url(#shadow)" pointerEvents="none"
          markerEnd={`url(#arrow-${l.key.split('-')[0]})`} />
      ))}
      {state.units.map((u) => {
        const pos = placeOf(u)
        if (!pos) return null
        return (
          <g key={u.id} transform={`translate(${pos[0]} ${pos[1]})`} data-unit={u.id} style={{ cursor: 'pointer' }}
            onClick={() => onSelectUnit?.(u.id)}>
            {selected === u.id && <circle r={25} fill="none" stroke="#ffd43b" strokeWidth={3} strokeDasharray="6 4" />}
            <circle r={19} fill={view.powers[u.owner]?.color ?? '#888'} stroke="#0d1117" strokeWidth={3} filter="url(#shadow)" />
            <circle r={19} fill="none" stroke="#fff" strokeOpacity={0.35} strokeWidth={1.5} />
            <path d={u.type === 'army' ? ARMY_ICON : FLEET_ICON} fill="#fff" pointerEvents="none" />
          </g>
        )
      })}
    </svg>
  )
}
