/** Значки поверх карти: ТЦК, стартові юніти, назви */
import type { Pt, TracePower, TracedProvince } from '../../../shared/mapTrace/types'
import { t, useLang } from '../../i18n'
import { STAR } from '../../MapView'

interface Props {
  provinces: TracedProvince[]
  spots: Pt[]
  powers: TracePower[]
  /** Назва під індексом ділянки; порожньо: не підписувати */
  label: (i: number) => string
}

export function TraceMarks({ provinces, spots, powers, label }: Props) {
  useLang()
  const color = new Map(powers.map((p) => [p.id, p.color]))
  return (
    <g pointerEvents="none" className="trace-marks">
      {provinces.map((p, i) => {
        const at = spots[i]
        if (!at) return null
        const [x, y] = at
        const fill = color.get(p.owner ?? '')
        return (
          <g key={i}>
            {label(i) && <text className={p.water ? 'trace-name sea' : 'trace-name'} x={x} y={y - (p.unit || p.supplyCenter ? 16 : 0)} textAnchor="middle" dy="0.34em">{label(i)}</text>}
            {p.unit && (
              <g data-unit={p.unit} transform={`translate(${x} ${y + 6})`}>
                <circle r={13} fill={fill} stroke="#f7efd8" strokeWidth={2.5} />
                <text textAnchor="middle" dy="0.36em" fontSize={14} fontWeight="bold" fill="#fff" stroke="#000" strokeOpacity={0.5} paintOrder="stroke">
                  {t(p.unit === 'army' ? 'unit.armyLetter' : 'unit.fleetLetter')}
                </text>
              </g>
            )}
            {p.supplyCenter && (
              <g data-sc transform={`translate(${x + (p.unit ? 24 : 0)} ${y + (p.unit ? 14 : 8)})`}>
                <circle r={11} fill="#f7efd8" stroke="#4a3b26" strokeWidth={1.2} />
                <polygon points={STAR} transform="scale(0.85)" fill={fill ?? '#b9a57a'} stroke="#4a3b26" strokeWidth={1} />
              </g>
            )}
          </g>
        )
      })}
    </g>
  )
}
