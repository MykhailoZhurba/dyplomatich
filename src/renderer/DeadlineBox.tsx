import { useState } from 'react'
import type { Result } from '../shared/api'
import { deadlineFromForm, MAX_HOURS, type DeadlineMode } from './deadlineForm'
import { t, tr, useLang } from './i18n'
import { formatLeft } from './notify'
import { ICON } from './icon'
import { Clock } from 'lucide-react'

interface Props {
  deadline: { at: number; auto: boolean } | undefined
  /** Мс до дедлайну (від'ємне після нього); null без дедлайну */
  left: number | null
  /** Хост ставить дедлайн; без нього блок лише показує відлік */
  onSet?: (o: { at: number | null; auto: boolean; repeat: boolean }) => Promise<Result> | void
}

/** Відлік до дедлайну фази для всіх і (у хоста) форма, щоб його поставити чи прибрати */
export function DeadlineBox({ deadline, left, onSet }: Props) {
  useLang()
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<DeadlineMode>('in')
  const [hours, setHours] = useState('24')
  const [local, setLocal] = useState('')
  const [auto, setAuto] = useState(false)
  const [repeat, setRepeat] = useState(false)
  const [error, setError] = useState('')
  if (!deadline && !onSet) return null

  const apply = async () => {
    const at = deadlineFromForm(mode, hours, local, Date.now())
    if (at === null) return setError(t('deadline.invalid'))
    const r = await onSet?.({ at, auto, repeat })
    if (r && !r.ok) return setError(tr(r.error))
    setError('')
    setOpen(false)
  }
  const time = left === null ? null : formatLeft(left, t('deadline.day'))
  return (
    <div className="deadline">
      {deadline && (
        <p className={`deadline-left${time ? '' : ' passed'}`} role="status">
          <Clock {...ICON} /> {time ? t('deadline.left', { time }) : t('deadline.passed')}
          {deadline.auto && time && <small className="deadline-auto">{t('deadline.auto')}</small>}
        </p>
      )}
      {onSet && !open && (
        <div className="row">
          <button className="small" onClick={() => setOpen(true)}>{deadline ? t('deadline.change') : t('deadline.set')}</button>
          {deadline && <button className="small" onClick={() => void onSet({ at: null, auto: false, repeat: false })}>{t('deadline.clear')}</button>}
        </div>
      )}
      {onSet && open && (
        <div className="deadline-form">
          <div className="row">
            <label><input type="radio" name="dl-mode" checked={mode === 'in'} onChange={() => setMode('in')} /> {t('deadline.modeIn')}</label>
            <label><input type="radio" name="dl-mode" checked={mode === 'at'} onChange={() => setMode('at')} /> {t('deadline.modeAt')}</label>
          </div>
          {mode === 'in'
            ? <label className="row">{t('deadline.hours')} <input className="text-input" type="number" min="0.1" max={MAX_HOURS} step="any" value={hours} onChange={(e) => setHours(e.target.value)} /></label>
            : <label className="row">{t('deadline.at')} <input className="text-input" type="datetime-local" value={local} onChange={(e) => setLocal(e.target.value)} /></label>}
          <label className="row"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> {t('deadline.autoOpt')}</label>
          <label className="row"><input type="checkbox" checked={repeat} onChange={(e) => setRepeat(e.target.checked)} /> {t('deadline.repeatOpt')}</label>
          {error && <p className="error" role="alert">{error}</p>}
          <div className="row">
            <button className="small primary" onClick={() => void apply()}>{t('deadline.set')}</button>
            <button className="small ghost" onClick={() => { setOpen(false); setError('') }}>{t('common.close')}</button>
          </div>
        </div>
      )}
    </div>
  )
}
