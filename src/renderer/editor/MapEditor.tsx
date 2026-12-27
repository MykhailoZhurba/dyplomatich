import { useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { BordersPanel } from './BordersPanel'
import { coastsShown, EMPTY_COAST_UI, type CoastUi } from './CoastPanel'
import { bundledDoc, bundledMapTitles } from './bundledMaps'
import { formatBundle, formatMapJson, formatViewJson } from './docIO'
import { provinceName, t, tr, useLang } from '../i18n'
import { downloadText, openBundle, saveBundle } from './editorFiles'
import { EditorCanvas, type EditorMode, type VertexPick } from './EditorCanvas'
import { historyReducer, initHistory, type History, type HistoryAction } from './history'
import { listCoasts, toggleCoastEdge } from './coastEdit'
import { mergeProvinces, toggleEdge, validateDoc, type EditorDoc } from './mapEdit'
import { addErrorText, addMap, hasMapLibrary } from '../mapRegistry'
import { NeighborsPanel } from './NeighborsPanel'
import { PowersPanel } from './PowersPanel'
import { LabelsPanel, PropertiesPanel } from './PropertiesPanel'
import { TraceScreen } from './trace/TraceScreen'
import { ValidationPanel } from './ValidationPanel'
import { ICON } from '../icon'
import { ImageUp, Redo2, Undo2 } from 'lucide-react'

const MODES: EditorMode[] = ['props', 'labels', 'neighbors', 'borders', 'powers']
const START_MAP = 'europe'
const reducer = (h: History<EditorDoc>, a: HistoryAction<EditorDoc>) => historyReducer(h, a)

/** Редактор карти: правки зберігаються в пам'яті, у файл потрапляють через «Зберегти як…». `onDirty` каже, чи є незбережені */
export function MapEditor({ onDirty }: { onDirty: (dirty: boolean) => void }) {
  const lang = useLang()
  const [h, dispatch] = useReducer(reducer, START_MAP, (id) => initHistory(bundledDoc(id)))
  const [mapId, setMapId] = useState(START_MAP)
  const [mode, setMode] = useState<EditorMode>('props')
  const [selected, setSelected] = useState<string | null>(null)
  const [cutPicks, setCutPicks] = useState<VertexPick[] | null>(null)
  const [merging, setMerging] = useState(false)
  const [mergeError, setMergeError] = useState('')
  const [coastUi, setCoastUi] = useState<CoastUi>(EMPTY_COAST_UI)
  const [message, setMessage] = useState('')
  const [canvasKey, setCanvasKey] = useState(0)
  const [libTitle, setLibTitle] = useState<string | null>(null) // назва, яку вводять для «Моїх карт»; null: поле закрите
  const [tracing, setTracing] = useState(false)
  const saved = useRef<EditorDoc | null>(h.present) // null: карта ще ніде не збережена
  const doc = h.present
  const dirty = doc !== saved.current
  useEffect(() => onDirty(dirty), [dirty])

  const set = (next: EditorDoc) => dispatch({ type: 'set', doc: next })
  const settle = () => dispatch({ type: 'settle' })
  const live = (next: EditorDoc) => dispatch({ type: 'live', doc: next })

  useEffect(() => {
    if (tracing) return // на екрані обведення своє скасування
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
  }, [tracing])

  const replaceDoc = (next: EditorDoc) => {
    dispatch({ type: 'reset', doc: next })
    saved.current = next
    setSelected(null)
    setCutPicks(null)
    setMerging(false)
    setCoastUi(EMPTY_COAST_UI)
    setCanvasKey((k) => k + 1)
  }
  const confirmDiscard = () => !dirty || window.confirm(t('ed.discard'))

  const changeMap = (id: string) => {
    if (!confirmDiscard()) return
    setMapId(id)
    replaceDoc(bundledDoc(id))
    setMessage('')
  }
  /** Карта з обведення: лишається незбереженою, поки її не збережуть у файл */
  const openTraced = (next: EditorDoc) => {
    if (!confirmDiscard()) return
    setMapId('')
    replaceDoc(next)
    saved.current = null
    setMessage('')
    setTracing(false)
  }
  const open = async () => {
    const r = await openBundle()
    if (!r.ok) return setMessage(t('ed.openFail', { error: tr(r.error) }))
    if (!r.doc || !confirmDiscard()) return
    replaceDoc(r.doc)
    setMessage(t('ed.opened'))
  }
  const save = async () => {
    const r = await saveBundle(doc)
    if (!r.ok) return setMessage(t('ed.saveFail', { error: tr(r.error) }))
    if (r.saved) {
      saved.current = doc
      setMessage(t('ed.saved'))
    }
  }
  // Лише карта без помилок перевірки потрапляє до «Моїх карт» (мова змінює тексти, не кількість)
  const playable = useMemo(() => (lang ? validateDoc(doc).length === 0 : false), [doc, lang])
  const addToLibrary = async (title: string) => {
    const r = await addMap(formatBundle(doc, title.trim()), title.trim())
    if (!r.ok) return setMessage(t('ed.libFail', { error: addErrorText(r) }))
    setLibTitle(null)
    setMessage(t('ed.libAdded'))
  }
  const exportRepo = () => {
    downloadText('map.json', formatMapJson(doc.map))
    setTimeout(() => downloadText('view.json', formatViewJson(doc.view)), 300)
  }

  const chooseMode = (m: EditorMode) => {
    setMode(m)
    setCoastUi((u) => ({ ...u, active: null, target: null }))
    setCutPicks(null)
    setMerging(false)
  }
  const onClickProvince = (id: string, shift: boolean) => {
    setMessage('')
    if (mode === 'neighbors' && selected && id !== selected) {
      const kinds = [selected, id].map((x) => doc.map.provinces.find((p) => p.id === x)?.type)
      if (!shift && kinds.includes('water')) return setMessage(t('ed.armyNoSea'))
      if (shift && kinds.includes('land')) return setMessage(t('ed.fleetNoLand'))
      if (!shift) return set(toggleEdge(doc, 'army', selected, id))
      if (coastsShown(doc, coastUi, selected).length > 0 && !coastUi.active) return setMessage(t('ed.coastNeedActive'))
      if (listCoasts(doc, id).length > 0) return setCoastUi({ ...coastUi, target: id }) // берег цілі обирають кнопками в панелі
      return fleetEdge(id)
    }
    if (mode === 'borders' && merging && selected && id !== selected) return mergeInto(selected, id)
    setSelected(id)
    setCoastUi((u) => ({ ...u, active: null, target: null }))
    setCutPicks(null)
    setMerging(false)
    setMergeError('')
  }
  /** Флотське ребро від вибраної провінції (чи її активного берега) до вузла `node` */
  const fleetEdge = (node: string) => {
    if (!selected) return
    setCoastUi((u) => ({ ...u, target: null }))
    if (!coastUi.active) return set(toggleEdge(doc, 'fleet', selected, node))
    const r = toggleCoastEdge(doc, selected, coastUi.active, node)
    if (!r.ok) return setMessage(r.error)
    set(r.doc)
  }
  const mergeInto = (keepId: string, removeId: string) => {
    const name = (x: string) => { const f = doc.map.provinces.find((p) => p.id === x); return f ? provinceName(f) : x }
    if (!window.confirm(t('ed.mergeConfirm', { from: name(removeId), to: name(keepId) }))) return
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

  if (tracing) return <TraceScreen onBack={() => setTracing(false)} onDone={openTraced} />

  return (
    <div className="editor">
      <div className="editor-bar">
        <label>{t('ed.map')} <select value={mapId} onChange={(e) => changeMap(e.target.value)}>
          {mapId === '' && <option value="">{t('trace.mapOption')}</option>}
          {bundledMapTitles().map(([id, t]) => <option key={id} value={id}>{t}</option>)}
        </select></label>
        <button onClick={() => void open()}>{t('ed.open')}</button>
        <button onClick={() => setTracing(true)}><ImageUp {...ICON} /> {t('trace.entry')}</button>
        <button onClick={() => void save()}>{t('ed.saveAs')}</button>
        <button onClick={exportRepo}>{t('ed.export')}</button>
        {hasMapLibrary() && libTitle === null && (
          <button disabled={!playable} title={playable ? undefined : t('ed.libNeedFix')} onClick={() => setLibTitle(doc.map.id)}>{t('ed.addToLibrary')}</button>
        )}
        {libTitle !== null && (
          <form className="row" onSubmit={(e) => { e.preventDefault(); void addToLibrary(libTitle) }}>
            <input autoFocus value={libTitle} maxLength={60} aria-label={t('ed.libTitle')} placeholder={t('ed.libTitle')} onChange={(e) => setLibTitle(e.target.value)} />
            <button type="submit" className="small">OK</button>
            <button type="button" className="small ghost" onClick={() => setLibTitle(null)}>{t('common.back')}</button>
          </form>
        )}
        <span className="sep" />
        <div className="seg" role="tablist" aria-label={t('ed.mode')}>
          {MODES.map((m) => <button key={m} role="tab" aria-selected={mode === m} className={mode === m ? 'active' : ''} onClick={() => chooseMode(m)}>{t(`ed.mode.${m}`)}</button>)}
        </div>
        <span className="sep" />
        <button disabled={h.past.length === 0} title="Ctrl+Z" onClick={() => dispatch({ type: 'undo' })}><Undo2 {...ICON} /> {t('ed.undo')}</button>
        <button disabled={h.future.length === 0} title="Ctrl+Y" onClick={() => dispatch({ type: 'redo' })}><Redo2 {...ICON} /> {t('ed.redo')}</button>
        <span className="muted">{dirty ? t('ed.dirty') : ''}{message ? ` ${message}` : ''}</span>
      </div>
      <div className="game">
        <div className="board">
          <EditorCanvas key={canvasKey} doc={doc} mode={mode} selected={selected} cutPicks={mode === 'borders' ? cutPicks : null} activeCoast={coastUi.active}
            onClickProvince={onClickProvince} onPickVertex={onPickVertex} onLive={live} onSettle={settle} />
        </div>
        <aside className="sidebar">
          <div className="sidebar-scroll">
          {mode === 'powers' && <PowersPanel doc={doc} onLive={live} onSet={set} onSettle={settle} />}
          {!selected && mode !== 'powers' && <section className="card"><p>{t('ed.selectHint')}</p></section>}
          {selected && mode === 'props' && <PropertiesPanel doc={doc} id={selected} onLive={live} onSet={set} onSettle={settle} />}
          {selected && mode === 'labels' && <LabelsPanel doc={doc} id={selected} onLive={live} onSettle={settle} />}
          {selected && mode === 'neighbors' && <NeighborsPanel doc={doc} id={selected} coastUi={coastUi} onCoastUi={setCoastUi} onSet={set} onTarget={fleetEdge} />}
          {selected && mode === 'borders' && (
            <BordersPanel doc={doc} id={selected} cutPicks={cutPicks} merging={merging} mergeError={mergeError}
              onStartMerge={() => { setMerging(true); setMergeError(''); setCutPicks(null) }} onCancelMerge={() => setMerging(false)}
              onStartCut={() => { setCutPicks([]); setMerging(false) }} onCancelCut={() => setCutPicks(null)}
              onDone={(d) => { set(d); setCutPicks(null) }} />
          )}
          </div>
          <div className="sidebar-action"><ValidationPanel doc={doc} onSet={set} /></div>
        </aside>
      </div>
    </div>
  )
}
