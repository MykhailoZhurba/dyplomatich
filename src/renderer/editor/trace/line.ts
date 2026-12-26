/** Незакінчена лінія олівця: точки кліків і відрізки між ними */
import type { Pt } from '../../../shared/mapTrace/types'

export interface Line {
  anchors: Pt[]
  /** segments[i] веде від anchors[i] до anchors[i + 1] */
  segments: Pt[][]
}

export const startLine = (at: Pt): Line => ({ anchors: [at], segments: [] })

export const extendLine = (line: Line, to: Pt, segment: Pt[]): Line => ({ anchors: [...line.anchors, to], segments: [...line.segments, segment] })

/** Прибирає останню точку; null, коли не лишилось жодної */
export const shortenLine = (line: Line): Line | null =>
  line.anchors.length > 1 ? { anchors: line.anchors.slice(0, -1), segments: line.segments.slice(0, -1) } : null

export const linePoints = (line: Line): Pt[] =>
  line.segments.length ? line.segments.flatMap((s, i) => (i ? s.slice(1) : s)) : [...line.anchors]

export const near = (a: Pt, b: Pt, radius: number): boolean => Math.hypot(a[0] - b[0], a[1] - b[1]) <= radius
