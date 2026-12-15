import { useRef, useState } from 'react'
import { fitLabel, t, useLang } from '../i18n'
import { STAR } from '../MapView'
import { DRAG_THRESHOLD, panBox, zoomAt, type Box } from '../mapZoom'
import { coastNeighbors } from './coastEdit'
import { moveVertex, neighborsOf, setGeometry, type EditorDoc } from './mapEdit'
import { parsePath, type Pt } from './path'

export type EditorMode = 'props' | 'labels' | 'neighbors' | 'borders' | 'powers'
export type PointKey = 'label' | 'unit' | 'sc'
export interface VertexPick { ring: number; i: number }

const INK = '#4a3b26'
const FILL = { land: '#e9dcb4', coast: '#efe2b8', water: '#9fc0dc' } as const
const POINT_COLORS: Record<PointKey, string> = { label: '#2a7', unit: '#27c', sc: '#d6a21e' }

interface Props {
  doc: EditorDoc
  mode: EditorMode
  selected: string | null
  /** Вершини, обрані для розрізання (режим «Розрізати») */
  cutPicks: VertexPick[] | null
  /** Активний берег вибраної провінції: підсвічуються лише його флотські сусіди */
  activeCoast?: string | null
  onClickProvince: (id: string, shift: boolean) => void
  onPickVertex: (pick: VertexPick) => void
  /** Проміжна зміна під час перетягування і її завершення (один крок скасування) */
  onLive: (doc: EditorDoc) => void
  onSettle: () => void
}

interface Gesture { id: number; base: EditorDoc; apply: (base: EditorDoc, at: Pt) => EditorDoc }

/** Полотно редактора: карта, підписи, оверлеї режимів, ручки перетягування, зум і зсув колесом/мишею */
export function EditorCanvas({ doc, mode, selected, cutPicks, activeCoast, onClickProvince, onPickVertex, onLive, onSettle }: Props) {
  useLang()
  const view = doc.view
  const full: Box = { x: 0, y: 0, w: view.width, h: view.height }
  const [box, setBox] = useState<Box>(full)
  const [svg, setSvg] = useState<SVGSVGElement | null>(null)
  const pan = useRef<{ id: number; sx: number; sy: number; box: Box; moved: boolean } | null>(null)
  const gesture = useRef<Gesture | null>(null)
  const justDragged = useRef(false)
  const unitsPerPx = box.w / (svg?.clientWidth || 900)

  const toMap = (cx: number, cy: number): Pt => {
    const m = svg?.getScreenCTM()
    if (!m) return [box.x, box.y]
    const p = new DOMPoint(cx, cy).matrixTransform(m.inverse())
    return [p.x, p.y]
  }
  const onWheel = (e: React.WheelEvent) => {
    const at = toMap(e.clientX, e.clientY)
    const factor = Math.exp(-e.deltaY * 0.0015)
    setBox((b) => zoomAt(b, full, at, factor))
  }
  const startGesture = (e: React.PointerEvent, apply: Gesture['apply']) => {
    if (e.button !== 0) return
    e.stopPropagation()
    svg?.setPointerCapture(e.pointerId)
    gesture.current = { id: e.pointerId, base: doc, apply }
  }
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return
    pan.current = { id: e.pointerId, sx: e.clientX, sy: e.clientY, box, moved: false }
    justDragged.current = false
  }
  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const g = gesture.current
    if (g?.id === e.pointerId) return onLive(g.apply(g.base, toMap(e.clientX, e.clientY)))
    const d = pan.current
    if (!d || d.id !== e.pointerId) return
    const dx = e.clientX - d.sx
    const dy = e.clientY - d.sy
    if (!d.moved) {
      if (Math.hypot(dx, dy) <= DRAG_THRESHOLD) return
      d.moved = true
      e.currentTarget.setPointerCapture(e.pointerId)
    }
    const scale = e.currentTarget.getScreenCTM()?.a || 1
    setBox(panBox(d.box, full, -dx / scale, -dy / scale))
  }
  const onPointerEnd = (e: React.PointerEvent<SVGSVGElement>) => {
    if (gesture.current?.id === e.pointerId) {
      gesture.current = null
      onSettle()
    }
    if (pan.current?.moved) justDragged.current = true
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
    pan.current = null
  }
  // Після перетягування карти клік не має вибирати провінцію
  const onClickCapture = (e: React.MouseEvent) => {
    if (!justDragged.current) return
    justDragged.current = false
    e.stopPropagation()
  }

  const sel = selected ? doc.map.provinces.find((p) => p.id === selected) : undefined
  const selGeo = selected ? view.geometry[selected] : undefined
  const armyN = selected && mode === 'neighbors' ? neighborsOf(doc, 'army', selected).whole : []
  const fleetN = !selected || mode !== 'neighbors' ? []
    : activeCoast ? coastNeighbors(doc, selected, activeCoast).map((n) => n.split('/')[0]!)
    : neighborsOf(doc, 'fleet', selected).whole
  const ownerColor = (id: string) => view.powers[doc.map.provinces.find((p) => p.id === id)?.initialOwner ?? '']?.color
  const r = 3.5 * unitsPerPx
  // Спершу море, потім суходіл: клік потрапляє у верхню провінцію
  const ordered = [...doc.map.provinces].sort((a, b) => Number(b.type === 'water') - Number(a.type === 'water'))

  const vertices = mode === 'borders' && selGeo ? (parsePath(selGeo.path) ?? []) : []
  const pointKeys: PointKey[] = mode === 'labels' && selGeo ? ['label', 'unit', 'sc'] : []

  return (
    <>
      <svg ref={setSvg} viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`} role="img" aria-label={t('ed.canvas')}
        style={{ fontFamily: 'Georgia, Cambria, serif', touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none' }}
        onWheel={onWheel} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerEnd} onPointerCancel={onPointerEnd}
        onClickCapture={onClickCapture}>
        <rect width={view.width} height={view.height} fill="#7fa3c4" />
        {ordered.map((p) => {
          const g = view.geometry[p.id]
          if (!g) return null
          const c = ownerColor(p.id)
          const isArmy = armyN.includes(p.id)
          const isFleet = fleetN.includes(p.id)
          return (
            <g key={p.id} data-province={p.id} onClick={(e) => onClickProvince(p.id, e.shiftKey)} style={{ cursor: 'pointer' }}>
              <path d={g.path} fill={FILL[p.type]} fillOpacity={p.type === 'water' ? 0.55 : 1} />
              {c && <path d={g.path} fill={c} fillOpacity={0.6} />}
              {isArmy && <path d={g.path} fill="#d22" fillOpacity={0.5} />}
              {isFleet && <path d={g.path} fill="#27c" fillOpacity={0.5} />}
              <path d={g.path} fill="none" stroke={INK} strokeOpacity={0.7} strokeWidth={1} vectorEffect="non-scaling-stroke" />
            </g>
          )
        })}
        {sel && selGeo && <path d={selGeo.path} fill="none" stroke="#f0b400" strokeWidth={3} vectorEffect="non-scaling-stroke" pointerEvents="none" />}

        {ordered.map((p) => {
          const g = view.geometry[p.id]
          if (!g) return null
          const water = p.type === 'water'
          const start = doc.map.startUnits.find((u) => u.at.split('/')[0] === p.id)
          const lab = fitLabel(p, g.fs ?? 15, g.tl)
          return (
            <g key={p.id} pointerEvents="none">
              <text x={g.label[0]} y={g.label[1]} dy="0.34em" textAnchor="middle" fontSize={lab.fs} fontFamily="'Forum', Georgia, serif"
                transform={g.rot ? `rotate(${g.rot} ${g.label[0]} ${g.label[1]})` : undefined} textLength={lab.tl} lengthAdjust="spacing"
                fill={water ? '#eaf3fb' : INK} fillOpacity={0.8}>{lab.text}</text>
              {p.supplyCenter && (
                <g transform={`translate(${g.sc[0]} ${g.sc[1]})`}>
                  <circle r={11} fill="#f7efd8" stroke={INK} strokeWidth={1.2} />
                  <polygon points={STAR} transform="scale(0.85)" fill={ownerColor(p.id) ?? '#b9a57a'} stroke={INK} strokeWidth={1} />
                </g>
              )}
              {start && (
                <g transform={`translate(${g.unit[0]} ${g.unit[1]})`}>
                  <circle r={13} fill={view.powers[start.owner]?.color ?? '#888'} stroke="#f7efd8" strokeWidth={2.5} />
                  <text textAnchor="middle" dy="0.36em" fontSize={14} fontWeight="bold" fill="#fff">{t(start.type === 'army' ? 'unit.armyLetter' : 'unit.fleetLetter')}</text>
                </g>
              )}
            </g>
          )
        })}

        {vertices.flatMap((ring, ri) => ring.map((pt, i) => {
          const picked = cutPicks?.some((c) => c.ring === ri && c.i === i)
          return (
            <circle key={`${ri}-${i}`} data-vertex={`${ri}-${i}`} cx={pt[0]} cy={pt[1]} r={picked ? r * 1.7 : r}
              fill={picked ? '#d22' : '#fff'} stroke="#111" strokeWidth={1} vectorEffect="non-scaling-stroke" style={{ cursor: cutPicks ? 'pointer' : 'move' }}
              onClick={cutPicks ? () => onPickVertex({ ring: ri, i }) : undefined}
              onPointerDown={cutPicks ? undefined : (e) => startGesture(e, (base, at) => moveVertex(base, pt, at))} />
          )
        }))}
        {cutPicks?.length === 2 && selGeo && (() => {
          const ring = parsePath(selGeo.path)?.[cutPicks[0]!.ring]
          const [a, b] = [ring?.[cutPicks[0]!.i], ring?.[cutPicks[1]!.i]]
          return a && b ? <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#d22" strokeWidth={2} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" pointerEvents="none" /> : null
        })()}
        {pointKeys.map((k) => selGeo && selected && (
          <circle key={k} data-point={k} cx={selGeo[k][0]} cy={selGeo[k][1]} r={r * 1.6} fill={POINT_COLORS[k]} fillOpacity={0.85} stroke="#fff" strokeWidth={2}
            vectorEffect="non-scaling-stroke" style={{ cursor: 'move' }}
            onPointerDown={(e) => startGesture(e, (base, at) => setGeometry(base, selected, { [k]: [Math.round(at[0]), Math.round(at[1])] as Pt }))} />
        ))}
      </svg>
      {box.w < full.w && <button type="button" className="zoom-reset" onClick={() => setBox(full)}>{t('map.resetZoom')}</button>}
    </>
  )
}
