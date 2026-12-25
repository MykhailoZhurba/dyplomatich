/** Обведення: верхня смуга, полотно й бічна панель трьох кроків */
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { ArrowLeft, ImageUp, Redo2, Undo2 } from 'lucide-react'
import { MAP_LIMITS, type MapBundle } from '../../../shared/mapCheck'
import { traceLoops, tracePaths } from '../../../shared/mapTrace/contours'
import { innerPoint } from '../../../shared/mapTrace/labelSpot'
import { tracedProvinces } from '../../../shared/mapTrace/provinces'
import { regionAt } from '../../../shared/mapTrace/regions'
import { regionColors, sameColor } from '../../../shared/mapTrace/regionColors'
import { regionStats } from '../../../shared/mapTrace/stats'
import { MIN_REGION_AREA, type Pt, type Stroke, type TraceDoc } from '../../../shared/mapTrace/types'
import { t, useLang } from '../../i18n'
import { ICON } from '../../icon'
import { issueText } from '../../mapIssues'
import { historyReducer, initHistory, type History, type HistoryAction } from '../history'
import { BoundsPanel, ERASER, type Tool } from './BoundsPanel'
import { finishTrace } from './finish'
import type { Picture } from './loadPicture'
import { NamesPanel } from './NamesPanel'
import { PaintPanel } from './PaintPanel'
import { paintedColors, regionTints } from './tint'
import { TraceCanvas } from './TraceCanvas'
import { TraceMarks } from './TraceMarks'
import { applyBrush, DETECT_MIN_AREA, fallbackName, markRegion, paintRegions, type Brush, type BrushHint } from './traceState'
import { useDraftSave } from './useDraftSave'
import { useOverlay } from './useOverlay'
import { usePencil } from './usePencil'
import { useTraceKeys } from './useTraceKeys'
import { useWalls } from './useWalls'

const STEPS = ['bounds', 'paint', 'names'] as const
type Step = (typeof STEPS)[number]
const reducer = (h: History<TraceDoc>, a: HistoryAction<TraceDoc>) => historyReducer(h, a)

interface Props {
  doc: TraceDoc
  picture: Picture
  onBack: () => void
  onOther: () => void
  onDone: (bundle: MapBundle) => void
  onDocSaved: (doc: TraceDoc) => void
}

export function TraceWorkspace({ picture, onBack, onOther, onDone, onDocSaved, ...props }: Props) {
  const lang = useLang()
  const [h, dispatch] = useReducer(reducer, props.doc, initHistory<TraceDoc>)
  const doc = h.present
  const [chosen, setStep] = useState<Step>('bounds')
  const [tool, setTool] = useState<Tool>('pencil')
  const [eraser, setEraser] = useState(ERASER.start)
  const [brush, setBrush] = useState<Brush>('sea')
  const [hint, setHint] = useState<BrushHint | null>(null)
  const [joinFrom, setJoinFrom] = useState<Pt | null>(null)
  const [named, setNamed] = useState<number | null>(null)
  const [focus, setFocus] = useState<Pt | null>(null)
  const [opacity, setOpacity] = useState(1)
  const [message, setMessage] = useState('')
  const [unsaved, setUnsaved] = useState(false)
  const [opening, setOpening] = useState(false)
  const inputs = useRef<(HTMLInputElement | null)[]>([])

  const set = (next: TraceDoc) => dispatch({ type: 'set', doc: next })
  const live = (next: TraceDoc) => dispatch({ type: 'live', doc: next })
  const settle = useCallback(() => dispatch({ type: 'settle' }), [])
  const addStroke = (stroke: Stroke) => set({ ...doc, strokes: [...doc.strokes, stroke] })

  const { wall, drawn, regions, busy } = useWalls(doc, picture.pixels)
  // з тисячами ділянок (шумне фото) пензлі й назви не мають сенсу, а підрахунок сусідів з'їв би пам'ять
  const tooMany = regions.count > MAP_LIMITS.provinces
  const step = tooMany ? 'bounds' : chosen
  const pencil = usePencil(picture.pixels, wall, addStroke)
  useDraftSave(doc, picture.blob, () => setUnsaved(true))
  // екран тримає свіжу чернетку, щоб «Лишити теперішню» не повернуло стару
  const saved = useRef(onDocSaved)
  saved.current = onDocSaved
  const latest = useRef(doc)
  latest.current = doc
  useEffect(() => () => saved.current(latest.current), [])

  const [url, setUrl] = useState('')
  useEffect(() => {
    const next = URL.createObjectURL(picture.blob)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [picture])

  const { marks, powers } = doc
  const provinces = useMemo(() => tracedProvinces(regions, { ...doc, marks, powers }, fallbackName), [regions, marks, powers])
  const colors = useMemo(() => (step === 'bounds' ? regionTints(regions) : paintedColors(provinces, powers)), [step, regions, provinces, powers])
  const overlay = useOverlay(regions, colors, step === 'bounds' ? { wall, drawn } : undefined)
  const stats = useMemo(() => (step === 'bounds' ? null : regionStats(regions)), [step === 'bounds', regions])
  const spots = useMemo(() => (stats ? Array.from({ length: regions.count }, (_, i) => innerPoint(regions, stats, i).at) : []), [regions, stats])
  const outlined = !tooMany && (step === 'names' || joinFrom !== null)
  const paths = useMemo(() => (outlined ? tracePaths(regions, traceLoops(regions), 1.2) : []), [outlined, regions])
  const names = useMemo(() => new Map(marks.flatMap((m) => (m.name ? [[regionAt(regions, m.at), m.name] as const] : []))), [regions, marks])

  const leaveLine = () => {
    pencil.finish()
    setJoinFrom(null)
  }
  const chooseTool = (next: Tool) => {
    leaveLine()
    setTool(next)
  }
  const chooseStep = (next: Step) => {
    leaveLine()
    setHint(null)
    setMessage('')
    setNamed(null)
    setStep(next)
  }
  const undo = (redo: boolean) => {
    if (!redo && pencil.drawing()) return pencil.back()
    setJoinFrom(null)
    dispatch({ type: redo ? 'redo' : 'undo' })
  }
  useTraceKeys({ step, undo, tool: chooseTool, pencil })

  const click = (at: Pt, upp: number, shift: boolean) => {
    setMessage('')
    // поки знайдені межі не перераховані, ділянки ще не ті
    if (busy && step !== 'bounds') return
    if (step === 'names') return inputs.current[regionAt(regions, at)]?.focus()
    if (step === 'paint') {
      const coastal = () => {
        const i = regionAt(regions, at)
        return provinces.some((p, o) => p.water && !!stats && stats.shared(i, o) > 0)
      }
      const area = brush === 'sea' || brush === 'neutral' || typeof brush === 'object'
      if (shift && area) {
        setHint(null)
        return set(paintRegions(doc, regions, provinces, sameColor(regionColors(regions, wall, picture.pixels), regionAt(regions, at)), brush))
      }
      const r = applyBrush(doc, regions, provinces, at, brush, coastal)
      setHint(r.hint ?? null)
      return set(r.doc)
    }
    if (tool === 'pencil') return pencil.click(at, upp, shift)
    if (!joinFrom) return setJoinFrom(at)
    setJoinFrom(null)
    if (regionAt(regions, joinFrom) !== regionAt(regions, at)) set({ ...doc, joins: [...doc.joins, [joinFrom, at]] })
  }
  const open = () => {
    pencil.finish()
    setOpening(true)
  }
  useEffect(() => {
    if (!opening) return
    // карту будуємо вже після перемалювання: у ділянках є й лінія, яку щойно завершив open
    setOpening(false)
    const r = finishTrace(regions, doc)
    if (r.ok) onDone(r.bundle)
    else setMessage(t('trace.openFail', { error: issueText(r.issue) }))
  }, [opening])
  const drawing = step === 'bounds' && tool === 'pencil'
  const highlight = step === 'names' ? named : joinFrom ? regionAt(regions, joinFrom) : null

  return (
    <div className="editor trace" onDragOver={(e) => e.preventDefault()} onDrop={(e) => e.preventDefault()}>
      <div className="editor-bar">
        <button type="button" onClick={onBack}><ArrowLeft {...ICON} /> {t('trace.back')}</button>
        <button type="button" onClick={onOther}><ImageUp {...ICON} /> {t('trace.other')}</button>
        <span className="sep" />
        <div className="seg" role="tablist" aria-label={t('trace.steps')}>
          {STEPS.map((s, i) => (
            <button key={s} type="button" role="tab" disabled={tooMany && s !== 'bounds'} aria-selected={step === s} className={step === s ? 'active' : ''} onClick={() => chooseStep(s)}>
              {i + 1}. {t(`trace.step.${s}`)}
            </button>
          ))}
        </div>
        <button type="button" className="primary-inline" disabled={busy} onClick={open}>{t('trace.open')}</button>
        <span className="sep" />
        <button type="button" disabled={h.past.length === 0 && !pencil.line} title="Ctrl+Z" onClick={() => undo(false)}><Undo2 {...ICON} /> {t('ed.undo')}</button>
        <button type="button" disabled={h.future.length === 0} title="Ctrl+Y" onClick={() => undo(true)}><Redo2 {...ICON} /> {t('ed.redo')}</button>
        <label className="trace-opacity">{t('trace.picture')}
          <input type="range" min={0} max={1} step={0.05} value={opacity} onChange={(e) => setOpacity(Number(e.target.value))} />
        </label>
      </div>
      {(message || unsaved) && <p className="trace-message" role="alert">{message || t('trace.noSave')}</p>}
      <div className="game">
        <div className="board">
          <TraceCanvas width={doc.width} height={doc.height} picture={url} opacity={opacity} overlay={overlay} focus={focus}
            eraser={step === 'bounds' && tool === 'erase' ? eraser : null} onClick={click}
            onHover={(at, upp, shift) => drawing && pencil.hover(at, upp, shift)} onDoubleClick={() => drawing && pencil.finish()}
            onErase={(pts, width) => addStroke({ kind: 'erase', pts, width })}>
            {highlight !== null && paths[highlight] && <path className="trace-highlight" d={paths[highlight]} />}
            {step !== 'bounds' && (
              <TraceMarks provinces={provinces} spots={spots} powers={powers}
                label={(i) => names.get(i) ?? (step === 'names' && lang ? provinces[i]!.id.slice(1) : '')} />
            )}
            {drawing && pencil.line && pencil.line.segments.map((s, i) => <polyline key={i} className="trace-line" points={s.join(' ')} />)}
            {drawing && pencil.preview && pencil.preview.length > 1 && <polyline className="trace-line preview" points={pencil.preview.join(' ')} />}
            {drawing && [...(pencil.line?.anchors ?? []), ...(pencil.preview ?? []).slice(-1)].map((p, i) => (
              <path key={i} className={i === 0 && pencil.line ? 'trace-anchor first' : 'trace-anchor'} d={`M${p[0]} ${p[1]}h0`} />
            ))}
          </TraceCanvas>
        </div>
        <aside className="sidebar">
          <div className="sidebar-scroll">
            {step === 'bounds' && (
              <BoundsPanel tool={tool} onTool={chooseTool} eraser={eraser} onEraser={setEraser} joining={joinFrom !== null}
                sensitivity={doc.sensitivity} minArea={doc.minArea} onMinArea={(minArea) => set({ ...doc, minArea })}
                onSensitivity={(sensitivity) => set({
                  ...doc, sensitivity,
                  // перший пошук одразу відкидає дірки в літерах, але вибір гравця не чіпає
                  minArea: doc.sensitivity === null && doc.minArea === MIN_REGION_AREA ? DETECT_MIN_AREA : doc.minArea
                })} />
            )}
            {step === 'paint' && <PaintPanel doc={doc} brush={brush} hint={hint} onBrush={(b) => { setBrush(b); setHint(null) }} onSet={set} onLive={live} onSettle={settle} />}
            {step === 'names' && (
              <NamesPanel provinces={provinces} names={names} inputs={inputs} onBlur={settle}
                onFocus={(i) => { setNamed(i); setFocus(spots[i] ?? null) }}
                onName={(i, name) => spots[i] && live(markRegion(doc, regions, spots[i], { name, nameEn: undefined }, stats ?? undefined))} />
            )}
          </div>
          <div className="sidebar-action">
            <p className={tooMany ? 'error' : ''} role="status">{t(busy ? 'trace.busy' : tooMany ? 'trace.tooMany' : 'trace.count', { n: regions.count, max: MAP_LIMITS.provinces })}</p>
          </div>
        </aside>
      </div>
    </div>
  )
}
