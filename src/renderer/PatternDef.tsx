import { patternGeometry, patternSpec } from './patterns'

/** Темний штрих візерунка: напівпрозорий, щоб підписи й колір держави лишались читабельними */
const INK = '#14100a'
const STROKE_OPACITY = 0.34
const FILL_OPACITY = 0.3

/**
 * SVG-візерунок держави для режиму дальтоніка. `scale` стискає плитку для дрібних місць
 * (значок ТЦК, жетон юніта, щит у списку), де звичайна плитка не вмістилась би.
 */
export function PatternDef({ id, index, scale = 1 }: { id: string; index: number; scale?: number }) {
  const g = patternGeometry(patternSpec(index))
  const size = g.size * scale
  return (
    <pattern id={id} width={size} height={size} patternUnits="userSpaceOnUse" patternTransform={`rotate(${g.rotate})`}>
      <g transform={`scale(${scale})`}>
        {g.strokes.map((d, i) => (
          <path key={`s${i}`} d={d} fill="none" stroke={INK} strokeOpacity={STROKE_OPACITY} strokeWidth={Math.max(1.4, 3 * scale) / scale} strokeLinecap="butt" />
        ))}
        {g.fills.map((d, i) => <path key={`f${i}`} d={d} fill={INK} fillOpacity={FILL_OPACITY} />)}
      </g>
    </pattern>
  )
}
