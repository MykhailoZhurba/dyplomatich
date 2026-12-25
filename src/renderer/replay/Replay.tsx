import { useEffect, useState } from 'react'
import { startWeekOf, stateAt, type GameMap, type GameState, type ReplayFrame } from '../../core'
import { t, useLang } from '../i18n'
import { MapView } from '../MapView'
import type { MapView as View } from '../mapData'
import { frameLabel, renderReplayGif, saveBlob } from './renderGif'
import { ICON } from '../icon'
import { ChevronLeft, ChevronRight, Pause, Play, SkipBack, SkipForward } from 'lucide-react'

interface Props {
  map: GameMap
  view: View
  /** Будь-який стан цієї партії: з нього беруться поля, яких немає в кадрі */
  base: GameState
  frames: readonly ReplayFrame[]
  onClose: () => void
}

const SPEEDS = [0.5, 1, 2, 4] as const
/** Скільки триває кадр на швидкості 1× */
const BASE_DELAY = 1000

/** Перегляд запису партії: таймлайн, пуск і пауза, крок, швидкість і збереження в GIF */
export function Replay({ map, view, base, frames, onClose }: Props) {
  useLang()
  const last = frames.length - 1
  const [i, setI] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState<number>(1)
  const [gif, setGif] = useState<{ done: number; total: number } | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!playing) return
    if (i >= last) return setPlaying(false)
    const id = setTimeout(() => setI(i + 1), BASE_DELAY / speed)
    return () => clearTimeout(id)
  }, [playing, i, speed, last])

  const step = (d: number) => {
    setPlaying(false)
    setI((k) => Math.min(last, Math.max(0, k + d)))
  }
  const togglePlay = () => {
    if (!playing && i >= last) setI(0)
    setPlaying(!playing)
  }
  const onKey = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).tagName === 'SELECT') return
    if (e.key === ' ') togglePlay()
    else if (e.key === 'ArrowLeft') step(-1)
    else if (e.key === 'ArrowRight') step(1)
    else if (e.key === 'Escape') onClose()
    else return
    e.preventDefault()
  }
  const saveGif = async () => {
    setPlaying(false)
    setError('')
    setGif({ done: 0, total: frames.length })
    try {
      const blob = await renderReplayGif({ map, view, base, frames, delay: BASE_DELAY / speed, onProgress: (done, total) => setGif({ done, total }) })
      saveBlob(`diplomatych-${new Date().toISOString().slice(0, 10)}.gif`, blob)
    } catch (e) {
      setError((e as Error).message || t('replay.gifError'))
    } finally {
      setGif(null)
    }
  }

  const frame = frames[i]
  if (!frame) return null
  return (
    <div className="replay" role="dialog" aria-modal="true" aria-label={t('replay.title')} onKeyDown={onKey}>
      <div className="replay-map board">
        <MapView map={map} view={view} state={stateAt(base, frame)} />
      </div>
      <div className="replay-bar card">
        <div className="row replay-controls">
          <button className="small" onClick={() => step(-last)} disabled={i === 0} aria-label={t('replay.first')} title={t('replay.first')}><SkipBack {...ICON} /></button>
          <button className="small" onClick={() => step(-1)} disabled={i === 0} aria-label={t('replay.prev')} title={`${t('replay.prev')} (←)`}><ChevronLeft {...ICON} /></button>
          <button className="small primary" onClick={togglePlay} autoFocus aria-label={playing ? t('replay.pause') : t('replay.play')} title={`${playing ? t('replay.pause') : t('replay.play')} (␣)`}>
            {playing ? <Pause {...ICON} /> : <Play {...ICON} />}
          </button>
          <button className="small" onClick={() => step(1)} disabled={i === last} aria-label={t('replay.next')} title={`${t('replay.next')} (→)`}><ChevronRight {...ICON} /></button>
          <button className="small" onClick={() => step(last)} disabled={i === last} aria-label={t('replay.last')} title={t('replay.last')}><SkipForward {...ICON} /></button>
          <label>{t('replay.speed')}{' '}
            <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
              {SPEEDS.map((s) => <option key={s} value={s}>{s}×</option>)}
            </select>
          </label>
          <span className="replay-label">{frameLabel(frame, startWeekOf(base))} <small>({i + 1} / {frames.length})</small></span>
          <span className="spacer" />
          <button className="small" onClick={saveGif} disabled={!!gif}>
            {gif ? t('replay.gifProgress', { done: gif.done, total: gif.total }) : t('replay.saveGif')}
          </button>
          <button className="small ghost" onClick={onClose}>{t('replay.close')}</button>
        </div>
        <input type="range" className="replay-timeline" min={0} max={last} value={i} aria-label={t('replay.timeline')}
          onChange={(e) => { setPlaying(false); setI(Number(e.target.value)) }} />
        {error && <p className="error" role="alert">{error}</p>}
      </div>
    </div>
  )
}
