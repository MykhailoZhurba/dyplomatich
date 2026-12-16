/** Візерунки держав для режиму дальтоніка: чиста геометрія, без React і DOM */

export type PatternKind = 'lines' | 'cross' | 'dots' | 'checker' | 'waves' | 'zigzag'

export interface PatternSpec {
  kind: PatternKind
  /** Кут повороту всього візерунка, градуси */
  angle: number
  /** Сторона плитки в одиницях карти */
  size: number
}

/** Базовий набір: різні за формою, а не лише за нахилом, щоб їх відрізняли й при слабкому зорі */
const BASE: readonly { kind: PatternKind; angle: number }[] = [
  { kind: 'lines', angle: 45 },
  { kind: 'dots', angle: 0 },
  { kind: 'lines', angle: 0 },
  { kind: 'checker', angle: 0 },
  { kind: 'lines', angle: 90 },
  { kind: 'cross', angle: 45 },
  { kind: 'waves', angle: 0 },
  { kind: 'zigzag', angle: 0 }
]
export const PATTERN_BASE_COUNT = BASE.length
const BASE_SIZE = 18
/** Кожне наступне коло форм змінює густину й нахил: державі з номером i + 8 дістається інший вигляд */
const ROUND_SCALE = [1, 0.6, 1.6]
const ROUND_TURN = [0, 90, 45]

/** Візерунок держави за її номером у списку держав карти; детермінований, працює для будь-якої кількості */
export function patternSpec(index: number): PatternSpec {
  const i = Math.max(0, Math.floor(index))
  const base = BASE[i % BASE.length]!
  const round = Math.floor(i / BASE.length)
  const scale = ROUND_SCALE[round % ROUND_SCALE.length]! * (1 + 0.2 * Math.floor(round / ROUND_SCALE.length))
  return { kind: base.kind, angle: (base.angle + ROUND_TURN[round % ROUND_TURN.length]!) % 180, size: Math.round(BASE_SIZE * scale * 10) / 10 }
}

export const patternKey = (s: PatternSpec): string => `${s.kind}:${s.angle}:${s.size}`

export interface PatternGeometry {
  size: number
  rotate: number
  /** Контури для обводки (штрихи) */
  strokes: string[]
  /** Контури для заливки (крапки, клітинки) */
  fills: string[]
}

const f = (n: number) => String(Math.round(n * 100) / 100)

function circle(cx: number, cy: number, r: number): string {
  return `M${f(cx - r)} ${f(cy)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0Z`
}

/** Плитка візерунка в координатах 0..size; поворот застосовує patternTransform */
export function patternGeometry(spec: PatternSpec): PatternGeometry {
  const s = spec.size
  const h = s / 2
  const out: PatternGeometry = { size: s, rotate: spec.angle, strokes: [], fills: [] }
  switch (spec.kind) {
    case 'lines':
      out.strokes.push(`M0 ${f(h)}H${f(s)}`)
      break
    case 'cross':
      out.strokes.push(`M0 ${f(h)}H${f(s)}`, `M${f(h)} 0V${f(s)}`)
      break
    case 'dots':
      out.fills.push(circle(h, h, s * 0.17))
      break
    case 'checker':
      out.fills.push(`M0 0H${f(h)}V${f(h)}H0ZM${f(h)} ${f(h)}H${f(s)}V${f(s)}H${f(h)}Z`)
      break
    case 'waves':
      out.strokes.push(`M0 ${f(h)}Q${f(s / 4)} 0 ${f(h)} ${f(h)}T${f(s)} ${f(h)}`)
      break
    case 'zigzag':
      out.strokes.push(`M0 ${f(s * 0.7)}L${f(s / 4)} ${f(s * 0.3)}L${f(h)} ${f(s * 0.7)}L${f(s * 0.75)} ${f(s * 0.3)}L${f(s)} ${f(s * 0.7)}`)
      break
  }
  return out
}

/** Порядок держав карти = номер візерунка */
export function patternIndexes(powerIds: readonly string[]): Record<string, number> {
  return Object.fromEntries(powerIds.map((id, i) => [id, i]))
}
