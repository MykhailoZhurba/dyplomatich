import { useEffect, useReducer, useRef, useState } from 'react'
import { BordersPanel } from './BordersPanel'
import { bundledDoc, bundledMapTitles } from './bundledMaps'
import { formatMapJson, formatViewJson } from './docIO'
import { downloadText, openBundle, saveBundle } from './editorFiles'
import { EditorCanvas, type EditorMode, type VertexPick } from './EditorCanvas'
import { historyReducer, initHistory, type History, type HistoryAction } from './history'
import { mergeProvinces, toggleEdge, type EditorDoc } from './mapEdit'
import { NeighborsPanel } from './NeighborsPanel'
import { LabelsPanel, PropertiesPanel } from './PropertiesPanel'
import { ValidationPanel } from './ValidationPanel'

const MODES: [EditorMode, string][] = [['props', 'Властивості'], ['labels', 'Підписи'], ['neighbors', 'Сусіди'], ['borders', 'Межі']]
const START_MAP = 'europe'
const reducer = (h: History<EditorDoc>, a: HistoryAction<EditorDoc>) => historyReducer(h, a)

/** Редактор карти: правки зберігаються в пам'яті, у файл потрапляють через «Зберегти як…» */
export function MapEditor() {
  const [h, dispatch] = useReducer(reducer, START_MAP, (id) => initHistory(bundledDoc(id)))
  const [mapId, setMapId] = useState(START_MAP)
  const [mode, setMode] = useState<EditorMode>('props')
  const [selected, setSelected] = useState<string | null>(null)
  const [cutPicks, setCutPicks] = useState<VertexPick[] | null>(null)
  const [merging, setMerging] = useState(false)
  const [mergeError, setMergeError] = useState('')
  const [message, setMessage] = useState('')
  const [canvasKey, setCanvasKey] = useState(0)
  const saved = useRef(h.present)
  const doc = h.present
  const dirty = doc !== saved.current

  const set = (next: EditorDoc) => dispatch({ type: 'set', doc: next })
  const settle = () => dispatch({ type: 'settle' })
  const live = (next: EditorDoc) => dispatch({ type: 'live', doc: next })

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (!(e.ctrlKey || e.metaKey) || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && (el as HTMLInputElement).type !== 'range') return
      const key = e.key.toLowerCase()
      if (key === 'z') dispatch({ type: e.shiftKey ? 'redo' : 'undo' })
      else if (key === 'y') dispatch({ type: 'redo' })
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const replaceDoc = (next: EditorDoc) => {
    dispatch({ type: 'reset', doc: next })
    saved.current = next
    setSelected(null)
    setCutPicks(null)
    setMerging(false)
    setCanvasKey((k) => k + 1)
  }
  const confirmDiscard = () => !dirty || window.confirm('Незбережені зміни буде втрачено. Продовжити?')

  const changeMap = (id: string) => {
    if (!confirmDiscard()) return
    setMapId(id)
    replaceDoc(bundledDoc(id))
    setMessage('')
  }
  const open = async () => {
    const r = await openBundle()
    if (!r.ok) return setMessage(`Не вдалося відкрити: ${r.error}`)
    if (!r.doc || !confirmDiscard()) return
    replaceDoc(r.doc)
    setMessage('Файл відкрито')
  }
  const save = async () => {
    const r = await saveBundle(doc)
    if (!r.ok) return setMessage(`Не вдалося зберегти: ${r.error}`)
    if (r.saved) {
      saved.current = doc
      setMessage('Збережено')
    }
  }
  const exportRepo = () => {
    downloadText('map.json', formatMapJson(doc.map))
    setTimeout(() => downloadText('view.json', formatViewJson(doc.view)), 300)
  }

  const chooseMode = (m: EditorMode) => {
    setMode(m)
    setCutPicks(null)
    setMerging(false)
  }
  const onClickProvince = (id: string, shift: boolean) => {
    setMessage('')
    if (mode === 'neighbors' && selected && id !== selected) {
      const kinds = [selected, id].map((x) => doc.map.provinces.find((p) => p.id === x)?.type)
      if (!shift && kinds.includes('water')) return setMessage('Армія не ходить морем: для моря використовуйте Shift+клік (флот)')
      if (shift && kinds.includes('land')) return setMessage('Флот не заходить на суходіл')
      return set(toggleEdge(doc, shift ? 'fleet' : 'army', selected, id))
    }
    if (mode === 'borders' && merging && selected && id !== selected) return mergeInto(selected, id)
    setSelected(id)
    setCutPicks(null)
    setMerging(false)
    setMergeError('')
  }
  const mergeInto = (keepId: string, removeId: string) => {
    const name = (x: string) => doc.map.provinces.find((p) => p.id === x)?.name ?? x
    if (!window.confirm(`Злити «${name(removeId)}» у «${name(keepId)}»? Контур об'єднається, «${name(removeId)}» зникне.`)) return
    const r = mergeProvinces(doc, keepId, removeId)
    if (!r.ok) return setMergeError(r.error)
    setMergeError('')
    setMerging(false)
    set(r.doc)
  }
  const onPickVertex = (pick: VertexPick) => {
    setCutPicks((c) => {
      if (!c || c.length >= 2) return [pick]
      return c.some((x) => x.ring === pick.ring && x.i === pick.i) ? c : [...c, pick]
    })
  }

  return (
    <div className="editor">
      <div className="editor-bar">
        <label>Карта <select value={mapId} onChange={(e) => changeMap(e.target.value)}>
          {bundledMapTitles().map(([id, t]) => <option key={id} value={id}>{t}</option>)}
        </select></label>
        <button onClick={() => void open()}>Відкрити файл…</button>
        <button onClick={() => void save()}>Зберегти як…</button>
        <button onClick={exportRepo}>Експорт для репозиторію</button>
        <span className="sep" />
        <div className="seg" role="tablist" aria-label="Режим">
          {MODES.map(([m, t]) => <button key={m} role="tab" aria-selected={mode === m} className={mode === m ? 'active' : ''} onClick={() => chooseMode(m)}>{t}</button>)}
        </div>
        <span className="sep" />
        <button disabled={h.past.length === 0} title="Ctrl+Z" onClick={() => dispatch({ type: 'undo' })}>↶ Назад</button>
        <button disabled={h.future.length === 0} title="Ctrl+Y" onClick={() => dispatch({ type: 'redo' })}>↷ Вперед</button>
        <span className="muted">{dirty ? 'є незбережені зміни' : ''}{message ? ` ${message}` : ''}</span>
      </div>
      <div className="game">
        <div className="board">
          <EditorCanvas key={canvasKey} doc={doc} mode={mode} selected={selected} cutPicks={mode === 'borders' ? cutPicks : null}
            onClickProvince={onClickProvince} onPickVertex={onPickVertex} onLive={live} onSettle={settle} />
        </div>
        <aside className="sidebar">
          {!selected && <section className="card"><p>Оберіть провінцію кліком по карті. Колесо миші — масштаб, перетягування порожнього місця — зсув.</p></section>}
          {selected && mode === 'props' && <PropertiesPanel doc={doc} id={selected} onLive={live} onSet={set} onSettle={settle} />}
          {selected && mode === 'labels' && <LabelsPanel doc={doc} id={selected} onLive={live} onSettle={settle} />}
          {selected && mode === 'neighbors' && <NeighborsPanel doc={doc} id={selected} />}
          {selected && mode === 'borders' && (
            <BordersPanel doc={doc} id={selected} cutPicks={cutPicks} merging={merging} mergeError={mergeError}
              onStartMerge={() => { setMerging(true); setMergeError(''); setCutPicks(null) }} onCancelMerge={() => setMerging(false)}
              onStartCut={() => { setCutPicks([]); setMerging(false) }} onCancelCut={() => setCutPicks(null)}
              onDone={(d) => { set(d); setCutPicks(null) }} />
          )}
          <ValidationPanel doc={doc} />
        </aside>
      </div>
    </div>
  )
}
