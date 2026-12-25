import { useState, type ReactNode } from 'react'
import type { PowerId } from '../../core'
import type { Result } from '../../shared/api'
import { DECAY_MAX, PAPER_NOTE_MAX, POINTS_MAX, STABILITY_MAX, type Paper } from '../../shared/press'
import type { PlayerView } from '../../shared/protocol'
import { safe, t, tr, useLang } from '../i18n'
import { verdictText } from './Newspaper'
import { ReadButton } from './ReadButton'
import type { Press } from './usePress'

const PRESETS = [0, 5, 10]
const REASON_MAX = 100

interface Props {
  view: PlayerView
  drafts: Paper[] | undefined
  press: Press
  order: readonly PowerId[]
  pname: (p: PowerId) => string
  icon: (p: PowerId, size?: number) => ReactNode
  /** Оновити адмін-дані після дії */
  onDone: () => void
}

/** Ціле число з поля в межах 0..max, інакше null */
const intIn = (text: string, max: number): number | null => {
  const n = Number(text)
  return text.trim() !== '' && Number.isInteger(n) && n >= 0 && n <= max ? n : null
}

function useAction(onDone: () => void): [string, (job: Promise<Result> | undefined) => void] {
  const [error, setError] = useState('')
  const run = (job: Promise<Result> | undefined) => {
    void job?.then((r) => {
      setError(r.ok ? '' : r.error)
      onDone()
    })
  }
  return [error, run]
}

/**
 * Газета на оцінку. Поля тримають те, що набирає ведучий, і не перезаписуються опитуванням:
 * компонент створюється наново лише коли автор змінив текст (тоді й оцінка зникає).
 */
function Review({ paper, pname, icon, onDone }: { paper: Paper } & Pick<Props, 'pname' | 'icon' | 'onDone'>) {
  const { verdict } = paper
  const [points, setPoints] = useState(verdict ? String(verdict.points) : '')
  const [hidden, setHidden] = useState(verdict?.hidden === true)
  const [note, setNote] = useState(verdict?.note ?? '')
  const [error, run] = useAction(onDone)
  const value = intIn(points, POINTS_MAX)
  const rate = () => {
    if (value === null) return
    run(window.net?.reviewPaper(paper.power, { points: value, ...(hidden ? { hidden: true } : {}), ...(note.trim() ? { note: note.trim() } : {}) }))
  }
  return (
    <section className="card review">
      <h3>{icon(paper.power)} {pname(paper.power)}</h3>
      <div className="paper-preview">
        <h4>{safe(paper.title)}</h4>
        <p>{safe(paper.text)}</p>
        <small>{safe(paper.author)}</small>
      </div>
      <p className={`review-state${verdict ? ' rated' : ''}`} role="status">
        {verdict ? `${verdictText(verdict.points)}${verdict.hidden ? ` · ${t('press.notPrinted')}` : ''}` : t('press.unrated')}
      </p>
      <div className="review-points">
        <div className="seg" role="group" aria-label={t('press.points')}>
          {PRESETS.map((n) => (
            <button key={n} type="button" className={`small${value === n ? ' active' : ''}`} aria-pressed={value === n} onClick={() => setPoints(String(n))}>{n ? `+${n}` : n}</button>
          ))}
        </div>
        <input type="number" min={0} max={POINTS_MAX} value={points} aria-label={t('press.pointsOwn', { max: POINTS_MAX })} placeholder={`0–${POINTS_MAX}`} onChange={(e) => setPoints(e.target.value)} />
      </div>
      <label><input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} /> {t('press.dontPrint')}</label>
      <label>{t('press.note')}<input value={note} maxLength={PAPER_NOTE_MAX} onChange={(e) => setNote(e.target.value)} /></label>
      <button type="button" className="small" disabled={value === null} onClick={rate}>{verdict ? t('press.rerate') : t('press.rate')}</button>
      {error && <p className="error" role="alert">{tr(error)}</p>}
    </section>
  )
}

function StabilityRow({ power, value, pname, icon, onDone }: { power: PowerId; value: number } & Pick<Props, 'pname' | 'icon' | 'onDone'>) {
  const [text, setText] = useState('')
  const [reason, setReason] = useState('')
  const [error, run] = useAction(onDone)
  const next = intIn(text, STABILITY_MAX)
  const apply = () => {
    if (next === null) return
    run(window.net?.setStability(power, next, reason.trim() || undefined))
    setText('')
    setReason('')
  }
  return (
    <li>
      <form onSubmit={(e) => { e.preventDefault(); apply() }}>
        <div className="stability-edit">
          {icon(power)}
          <span className="name">{pname(power)}</span>
          <b>{value}</b>
          <input type="number" min={0} max={STABILITY_MAX} value={text} aria-label={t('press.newStability', { power: pname(power) })} onChange={(e) => setText(e.target.value)} />
          <button type="submit" className="small" disabled={next === null}>{t('press.change')}</button>
        </div>
        {text !== '' && <input className="stability-reason" value={reason} maxLength={REASON_MAX} placeholder={t('press.reason')} aria-label={t('press.reason')} onChange={(e) => setReason(e.target.value)} />}
      </form>
      {error && <p className="error" role="alert">{tr(error)}</p>}
    </li>
  )
}

function Decay({ value, onDone }: { value: number; onDone: () => void }) {
  const [text, setText] = useState<string | null>(null)
  const [error, run] = useAction(onDone)
  const next = intIn(text ?? '', DECAY_MAX)
  const save = () => {
    if (next === null) return
    run(window.net?.setDecay(next))
    setText(null)
  }
  return (
    <form className="decay" onSubmit={(e) => { e.preventDefault(); save() }}>
      <label htmlFor="decay">{t('press.decay')}</label>
      <input id="decay" type="number" min={0} max={DECAY_MAX} value={text ?? String(value)} onChange={(e) => setText(e.target.value)} />
      <button type="submit" className="small" disabled={next === null || next === value}>{t('press.save')}</button>
      {error && <p className="error" role="alert">{tr(error)}</p>}
    </form>
  )
}

/** Вкладка «Газети» ведучого: оцінки, стабільність, щоходове зменшення */
export function LeaderPress({ view, drafts, press, order, pname, icon, onDone }: Props) {
  useLang()
  const data = view.press
  const over = view.state.winners.length > 0
  const sorted = [...(drafts ?? [])].sort((a, b) => order.indexOf(a.power) - order.indexOf(b.power))
  return (
    <>
      <section className="card"><ReadButton press={press} /></section>
      {!over && sorted.length === 0 && <section className="card"><p className="empty">{t('press.noDrafts')}</p></section>}
      {!over && sorted.map((p) => <Review key={`${p.power}\n${p.title}\n${p.text}`} paper={p} pname={pname} icon={icon} onDone={onDone} />)}
      {data && (
        <section className="card">
          <h3>{t('press.stability')}</h3>
          <ul className="stability-list">
            {order.filter((p) => data.stability[p] !== undefined).map((p) => <StabilityRow key={p} power={p} value={data.stability[p]!} pname={pname} icon={icon} onDone={onDone} />)}
          </ul>
          <Decay value={data.decay} onDone={onDone} />
          <p className="hint">{t('press.noEffect')}</p>
        </section>
      )}
    </>
  )
}
