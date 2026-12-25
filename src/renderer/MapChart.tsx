/** Оформлення карти під старовинну гравюру: лінії води вздовж берега, рамка з поділками, роза вітрів */

export const SEA = '#8fabae'
const WATERLINE = '#5f7f86'
const CHART_INK = '#3b2f20'
const CHART_PAPER = '#efe4c4'

/** Ширина рамки з поділками, в одиницях карти */
const FRAME = 10
const TICK = 50

/** Лінії води: [ширина обводки берега, колір, непрозорість], від дальньої до ближньої. Суходіл малюється поверх, тож видно лише морський бік */
type Waterline = readonly [number, string, number]
const FAR_LINES: readonly Waterline[] = [[40, WATERLINE, 0.35], [38, SEA, 1], [26, WATERLINE, 0.5], [23.6, SEA, 1]]
const NEAR_LINES: readonly Waterline[] = [[13, WATERLINE, 0.75], [10.4, '#b9cdc9', 1]]

/** Концентричні лінії вздовж берега, як на гравійованих морських картах. Без фільтрів; дальні лінії беруть спрощений берег, тож зум лишається швидким */
export function Waterlines({ coast, farCoast, width, height }: { coast: string; farCoast: string; width: number; height: number }) {
  const line = (d: string) => ([w, color, opacity]: Waterline) => <path key={w} d={d} stroke={color} strokeOpacity={opacity} strokeWidth={w} />
  return (
    <g pointerEvents="none" fill="none" strokeLinejoin="round" clipPath="url(#chart-area)">
      <clipPath id="chart-area"><rect width={width} height={height} /></clipPath>
      {FAR_LINES.map(line(farCoast))}
      {NEAR_LINES.map(line(coast))}
    </g>
  )
}

/** Рамка карти з чорно-білими поділками */
export function ChartFrame({ width, height }: { width: number; height: number }) {
  const h = FRAME / 2
  const line = { x: h, y: h, width: width - FRAME, height: height - FRAME, fill: 'none' }
  return (
    <g pointerEvents="none">
      <rect {...line} stroke={CHART_PAPER} strokeWidth={FRAME} />
      <rect {...line} stroke={CHART_INK} strokeWidth={FRAME * 0.5} strokeDasharray={`${TICK} ${TICK}`} />
      <rect x={FRAME} y={FRAME} width={width - 2 * FRAME} height={height - 2 * FRAME} fill="none" stroke={CHART_INK} strokeWidth={1.5} />
      <rect x={0.75} y={0.75} width={width - 1.5} height={height - 1.5} fill="none" stroke={CHART_INK} strokeWidth={1.5} />
    </g>
  )
}

/** Де на вбудованій карті є вільне море для рози вітрів: [x, y, радіус] */
const ROSE_AT: Record<string, readonly [number, number, number]> = { europe: [104, 590, 72] }

const spike = (deg: number, length: number, width: number, r: number) => {
  const tip = `0 ${-r * length}`
  const base = r * width
  return (
    <g key={deg} transform={`rotate(${deg})`}>
      <path d={`M${tip}L${base} ${-base}L0 0Z`} fill={CHART_PAPER} stroke={CHART_INK} strokeWidth={1} strokeLinejoin="round" />
      <path d={`M${tip}L${-base} ${-base}L0 0Z`} fill={CHART_INK} stroke={CHART_INK} strokeWidth={1} strokeLinejoin="round" />
    </g>
  )
}

/** Роза вітрів; для карт без відомого вільного місця не малюється */
export function CompassRose({ mapId }: { mapId: string }) {
  const at = ROSE_AT[mapId]
  if (!at) return null
  const [x, y, r] = at
  return (
    <g transform={`translate(${x} ${y})`} pointerEvents="none" opacity={0.72}>
      <circle r={r * 0.62} fill="none" stroke={CHART_INK} strokeWidth={1} />
      <circle r={r * 0.56} fill="none" stroke={CHART_INK} strokeWidth={2.5} strokeDasharray="1 4.2" />
      {[45, 135, 225, 315].map((d) => spike(d, 0.62, 0.09, r))}
      {[0, 90, 180, 270].map((d) => spike(d, 0.92, 0.12, r))}
      <circle r={r * 0.06} fill={CHART_PAPER} stroke={CHART_INK} strokeWidth={1} />
      <path d={`M0 ${-r * 1.24}l5 9l-5 -3l-5 3Z`} fill={CHART_INK} />
    </g>
  )
}
