/** Олівець: кліки, попередній перегляд і завершення лінії */
import { useEffect, useRef, useState } from 'react'
import { edgeCost, snapPath } from '../../../shared/mapTrace/livewire'
import { WALL_WIDTH, type Pixels, type Pt, type Stroke } from '../../../shared/mapTrace/types'
import { extendLine, linePoints, near, shortenLine, startLine, type Line } from './line'
import { snapToWall } from './snapWall'

/** Відстані в екранних пікселях: прилипання й «той самий клік» */
const SNAP = 8
const SAME = 4

export function usePencil(pixels: Pixels, wall: Uint8Array, commit: (stroke: Stroke) => void) {
  const [line, setLine] = useState<Line | null>(null)
  const [preview, setPreview] = useState<Pt[] | null>(null)
  const current = useRef<Line | null>(null)
  const cost = useRef<Float32Array | null>(null)
  const frame = useRef(0)
  const pointer = useRef<{ at: Pt; upp: number; straight: boolean } | null>(null)
  const { width, height } = pixels

  const costs = (): Float32Array => (cost.current ??= edgeCost(pixels))
  useEffect(() => {
    // ціну країв рахуємо наперед, щоб перший рух олівця не смикався
    const timer = setTimeout(() => void (cost.current ??= edgeCost(pixels)), 300)
    return () => clearTimeout(timer)
  }, [pixels])
  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  const update = (next: Line | null) => {
    current.current = next
    setLine(next)
    setPreview(null)
  }
  const route = (from: Pt, to: Pt, straight: boolean): Pt[] => (straight ? [from, to] : snapPath(costs(), width, height, from, to))
  const snap = (at: Pt, upp: number): Pt => snapToWall(wall, width, height, at, SNAP * upp)

  const finish = () => {
    const done = current.current
    cancelAnimationFrame(frame.current)
    frame.current = 0
    update(null)
    if (done?.segments.length) commit({ kind: 'wall', pts: linePoints(done), width: WALL_WIDTH })
  }
  const click = (at: Pt, upp: number, straight: boolean) => {
    const drawn = current.current
    if (!drawn) return update(startLine(snap(at, upp)))
    const last = drawn.anchors[drawn.anchors.length - 1]!
    const first = drawn.anchors[0]!
    if (drawn.anchors.length > 1 && near(at, first, SNAP * upp)) {
      current.current = extendLine(drawn, first, route(last, first, straight))
      return finish()
    }
    const to = snap(at, upp)
    if (!near(to, last, SAME * upp)) update(extendLine(drawn, to, route(last, to, straight)))
  }
  const hover = (at: Pt, upp: number, straight: boolean) => {
    pointer.current = { at, upp, straight }
    if (frame.current) return
    frame.current = requestAnimationFrame(() => {
      frame.current = 0
      const p = pointer.current
      const drawn = current.current
      if (!p) return
      const to = snap(p.at, p.upp)
      setPreview(drawn ? route(drawn.anchors[drawn.anchors.length - 1]!, to, p.straight) : [to])
    })
  }
  return {
    line,
    preview,
    click,
    hover,
    finish,
    back: () => current.current && update(shortenLine(current.current)),
    cancel: () => update(null),
    drawing: () => current.current !== null
  }
}
