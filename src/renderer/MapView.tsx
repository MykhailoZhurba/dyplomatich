import type { GameMap, GameState } from '../core'
import { provOf } from '../core'
import type { MapView as View } from './mapData'

const NEUTRAL = '#e8dcb8'
const WATER = '#a9c4de'

interface Props {
  map: GameMap
  view: View
  state: GameState
}

/** Карта в SVG: провінції у кольорах власників, ЦС, підписи й юніти */
export function MapView({ map, view, state }: Props) {
  const colorOf = (id: string): string => {
    const p = map.provinces[id]
    if (p?.type === 'water') return WATER
    const owner = state.owners[id]
    return (owner && view.powers[owner]?.color) || NEUTRAL
  }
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
      {state.units.map((u) => {
        const g = view.geometry[provOf(u.at)]
        if (!g) return null
        return (
          <g key={u.id} transform={`translate(${g.unit[0]} ${g.unit[1]})`}>
            <circle r={18} fill={view.powers[u.owner]?.color ?? '#888'} stroke="#111" strokeWidth={3} />
            <text textAnchor="middle" dy="0.35em" fontSize={16} fontWeight="bold" fill="#fff">
              {u.type === 'army' ? 'A' : 'Ф'}
            </text>
          </g>
        )
      })}
    </svg>
  )
}
