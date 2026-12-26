/** Полотно обведення: картинка, накладка, масштаб і зсув, клік, гумка */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Pt } from '../../../shared/mapTrace/types'
import { t, useLang } from '../../i18n'
import { DRAG_THRESHOLD, panBox, zoomAt, type Box } from '../../mapZoom'

interface Props {
  width: number
  height: number
  picture: string
  opacity: number
  overlay: string | null
  /** Діаметр гумки в екранних пікселях; null: лівою кнопкою клікають і тягнуть карту */
  eraser: number | null
  /** Показати це місце, якщо його не видно */
  focus: Pt | null
  /** `upp`: скільки пікселів полотна в одному екранному */
  onClick: (at: Pt, upp: number, shift: boolean) => void
  onHover: (at: Pt, upp: number, shift: boolean) => void
  onDoubleClick: () => void
  onErase: (pts: Pt[], width: number) => void
  children: ReactNode
}

interface Gesture { id: number; kind: 'press' | 'pan' | 'erase'; sx: number; sy: number; box: Box; upp: number }

export function TraceCanvas(props: Props) {
  useLang()
  const { width, height, eraser } = props
  const full: Box = { x: 0, y: 0, w: width, h: height }
  const [box, setBox] = useState<Box>(full)
  const [svg, setSvg] = useState<SVGSVGElement | null>(null)
  const [cursor, setCursor] = useState<{ at: Pt; upp: number } | null>(null)
  const [trail, setTrail] = useState<{ pts: Pt[]; width: number } | null>(null)
  const gesture = useRef<Gesture | null>(null)
  const erased = useRef<Pt[]>([])
  const space = useRef(false)
  const inside = useRef(false)

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return
      space.current = e.type === 'keydown'
      // пробіл над картою не гортає сторінку й не тисне кнопку у фокусі
      if (inside.current) e.preventDefault()
    }
    window.addEventListener('keydown', key)
    window.addEventListener('keyup', key)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener('keyup', key)
    }
  }, [])

  const { focus } = props
  useEffect(() => {
    if (!focus) return
    setBox((b) => {
      const seen = focus[0] >= b.x && focus[0] <= b.x + b.w && focus[1] >= b.y && focus[1] <= b.y + b.h
      return seen ? b : panBox(b, { x: 0, y: 0, w: width, h: height }, focus[0] - b.x - b.w / 2, focus[1] - b.y - b.h / 2)
    })
  }, [focus, width, height])

  const place = (e: React.MouseEvent): { at: Pt; upp: number } => {
    const m = svg?.getScreenCTM()
    if (!m) return { at: [0, 0], upp: 1 }
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse())
    return { at: [Math.max(0, Math.min(width - 1, p.x)), Math.max(0, Math.min(height - 1, p.y))], upp: 1 / m.a }
  }
  const down = (e: React.PointerEvent<SVGSVGElement>) => {
    const { at, upp } = place(e)
    const kind = e.button !== 0 || space.current ? 'pan' : eraser === null ? 'press' : 'erase'
    gesture.current = { id: e.pointerId, kind, sx: e.clientX, sy: e.clientY, box, upp }
    e.currentTarget.setPointerCapture(e.pointerId)
    if (kind === 'erase') {
      erased.current = [at]
      setTrail({ pts: [at], width: eraser! * upp })
    }
  }
  const move = (e: React.PointerEvent) => {
    const { at, upp } = place(e)
    if (eraser !== null) setCursor({ at, upp })
    const g = gesture.current
    if (!g || g.id !== e.pointerId) return props.onHover(at, upp, e.shiftKey)
    if (g.kind === 'erase') {
      erased.current = [...erased.current, at]
      return setTrail({ pts: erased.current, width: eraser! * g.upp })
    }
    const dx = e.clientX - g.sx
    const dy = e.clientY - g.sy
    if (g.kind === 'press' && Math.hypot(dx, dy) <= DRAG_THRESHOLD) return
    g.kind = 'pan'
    setBox(panBox(g.box, full, -dx * g.upp, -dy * g.upp))
  }
  const up = (e: React.PointerEvent) => {
    const g = gesture.current
    if (!g || g.id !== e.pointerId) return
    gesture.current = null
    setTrail(null)
    if (g.kind === 'erase') return props.onErase(erased.current, eraser! * g.upp)
    if (g.kind === 'press' && e.type === 'pointerup') {
      const { at, upp } = place(e)
      props.onClick(at, upp, e.shiftKey)
    }
  }

  return (
    <>
      <svg ref={setSvg} className="trace-svg" viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`} role="img" aria-label={t('trace.canvas')}
        data-tool={eraser === null ? 'click' : 'erase'}
        onWheel={(e) => { const { at } = place(e); setBox((b) => zoomAt(b, full, at, Math.exp(-e.deltaY * 0.0015))) }}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        onPointerEnter={() => (inside.current = true)} onPointerLeave={() => { inside.current = false; setCursor(null) }}
        onContextMenu={(e) => e.preventDefault()} onDoubleClick={props.onDoubleClick}>
        <rect width={width} height={height} className="trace-ground" />
        <image href={props.picture} width={width} height={height} opacity={props.opacity} preserveAspectRatio="none" />
        {props.overlay && <image className="trace-overlay" href={props.overlay} width={width} height={height} preserveAspectRatio="none" />}
        {props.children}
        {trail && (
          <polyline className="trace-trail" points={(trail.pts.length > 1 ? trail.pts : [trail.pts[0]!, trail.pts[0]!]).join(' ')} strokeWidth={trail.width} />
        )}
        {eraser !== null && cursor && (
          <g pointerEvents="none">
            <circle className="trace-cursor under" cx={cursor.at[0]} cy={cursor.at[1]} r={(eraser / 2) * cursor.upp} />
            <circle className="trace-cursor" cx={cursor.at[0]} cy={cursor.at[1]} r={(eraser / 2) * cursor.upp} />
          </g>
        )}
      </svg>
      {box.w < full.w && <button type="button" className="zoom-reset" onClick={() => setBox(full)}>{t('map.resetZoom')}</button>}
    </>
  )
}
