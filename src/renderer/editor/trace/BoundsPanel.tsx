/** Крок «Межі»: інструменти й пошук меж */
import { useEffect, useRef, useState } from 'react'
import { Eraser, Link2, Pencil, ScanSearch, Trash2 } from 'lucide-react'
import { t, useLang } from '../../i18n'
import { ICON } from '../../icon'

export type Tool = 'pencil' | 'erase' | 'join'
export const DETECT_DEFAULT = 0.5
export const ERASER = { min: 6, max: 60, start: 20 }
const TOOLS = [['pencil', Pencil, 'P'], ['erase', Eraser, 'E'], ['join', Link2, 'J']] as const

interface Props {
  tool: Tool
  onTool: (tool: Tool) => void
  eraser: number
  onEraser: (size: number) => void
  sensitivity: number | null
  onSensitivity: (value: number | null) => void
  minArea: number
  onMinArea: (value: number) => void
  joining: boolean
}

/** Найбільша «найменша ділянка» на повзунку: сторона квадрата в пікселях полотна */
const SIDE = { min: 8, max: 80 }

/** Повзунок, що застосовує значення, коли рука зупинилась: перерахунок ділянок не встиг би за рухом */
function SlowSlider({ label, value, min, max, step, onValue }: { label: string; value: number; min: number; max: number; step: number; onValue: (value: number) => void }) {
  const [dragged, setDragged] = useState<number | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const apply = useRef(onValue)
  apply.current = onValue
  useEffect(() => () => clearTimeout(timer.current), [])
  useEffect(() => setDragged(null), [value])
  const slide = (next: number) => {
    setDragged(next)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => apply.current(next), 250)
  }
  return (
    <label>{label}
      <input type="range" min={min} max={max} step={step} value={dragged ?? value} onChange={(e) => slide(Number(e.target.value))} />
    </label>
  )
}

export function BoundsPanel({ tool, onTool, eraser, onEraser, sensitivity, onSensitivity, minArea, onMinArea, joining }: Props) {
  useLang()
  const hint = tool === 'join' && joining ? 'trace.join.second' : (`trace.${tool}.hint` as const)
  return (
    <>
      <section className="card">
        <h3>{t('trace.tools')}</h3>
        <div className="seg trace-tools">
          {TOOLS.map(([id, Icon, key]) => (
            <button key={id} type="button" aria-pressed={tool === id} aria-keyshortcuts={key} title={`${t(`trace.tool.${id}`)} (${key})`} onClick={() => onTool(id)}>
              <Icon {...ICON} /> {t(`trace.tool.${id}`)}
            </button>
          ))}
        </div>
        <p className="hint">{t(hint)}</p>
        {tool === 'erase' && (
          <label>{t('trace.erase.size')}
            <input type="range" min={ERASER.min} max={ERASER.max} value={eraser} onChange={(e) => onEraser(Number(e.target.value))} />
          </label>
        )}
      </section>
      <section className="card">
        {sensitivity === null ? (
          <button type="button" onClick={() => onSensitivity(DETECT_DEFAULT)}><ScanSearch {...ICON} /> {t('trace.detect')}</button>
        ) : (
          <>
            <SlowSlider label={t('trace.detect.level')} min={0} max={1} step={0.05} value={sensitivity} onValue={onSensitivity} />
            <button type="button" className="small ghost" onClick={() => onSensitivity(null)}>
              <Trash2 {...ICON} /> {t('trace.detect.clear')}
            </button>
          </>
        )}
      </section>
      <section className="card">
        <SlowSlider label={t('trace.minArea')} min={SIDE.min} max={SIDE.max} step={2} value={Math.round(Math.sqrt(minArea))} onValue={(side) => onMinArea(side * side)} />
        <p className="hint">{t('trace.minArea.hint')}</p>
      </section>
    </>
  )
}
