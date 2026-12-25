import { useRef } from 'react'
import type { PowerId } from '../../core'
import type { Paper } from '../../shared/press'
import { powerName, safe, t, useLang } from '../i18n'
import { weekLabel } from '../i18n/calendar'
import { ICON } from '../icon'
import { PowerIcon, type PowerLook } from '../PowerIcon'
import { trapTab, useDialogFocus } from '../TurnSummary'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { PaperPhoto } from './PhotoPicker'
import { issueOf, issueTurns } from './pressModel'
import type { Press } from './usePress'

interface Props {
  press: Press
  looks: Record<PowerId, PowerLook | undefined>
  order: readonly PowerId[]
  startWeek?: number
}

export const verdictText = (points: number): string => (points > 0 ? t('press.verdict.plus', { n: points }) : t('press.verdict.zero'))

function Article({ paper, looks }: { paper: Paper; looks: Props['looks'] }) {
  const hidden = paper.verdict?.hidden
  return (
    <article className="paper-article">
      <header className="paper-country">
        <PowerIcon look={looks[paper.power]} id={paper.power} size={20} powers={looks} />
        {powerName(looks[paper.power], paper.power)}
      </header>
      {hidden && <p className="paper-hidden">{t('press.hidden')}</p>}
      {/* Прихований зміст хост надсилає лише своїй державі й ведучому */}
      {paper.title && <h3>{safe(paper.title)}</h3>}
      <PaperPhoto id={paper.photo} />
      {paper.text && <p className="paper-text">{safe(paper.text)}</p>}
      <p className="paper-author">{safe(paper.author)}</p>
      {paper.verdict && (
        <p className="paper-verdict">
          <b>{verdictText(paper.verdict.points)}</b>
          {paper.verdict.note && <span> {safe(paper.verdict.note)}</span>}
        </p>
      )}
    </article>
  )
}

function Page({ press, looks, order, startWeek }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  useDialogFocus(ref, 'paper')
  const turns = issueTurns(press.papers)
  // після відкату вибраного випуску може вже не бути: показуємо найновіший
  const found = turns.indexOf(press.issue)
  const at = found >= 0 ? found : turns.length - 1
  const turn = turns[at]
  const close = press.closePaper
  return (
    <div className="modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) close() }}>
      <div ref={ref} tabIndex={-1} className="card newspaper" role="dialog" aria-modal="true" aria-labelledby="paper-title"
        onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); close() } else trapTab(e) }}>
        <header className="paper-head">
          <button type="button" className="small ghost" disabled={at <= 0} onClick={() => press.setIssue(turns[at - 1]!)}><ChevronLeft {...ICON} /> {t('press.prev')}</button>
          <div className="paper-masthead">
            <h2 id="paper-title">{turn ? t('press.masthead', { turn }) : t('press.title')}</h2>
            {turn && <small>{weekLabel(turn, startWeek)}</small>}
          </div>
          <button type="button" className="small ghost" disabled={at < 0 || at >= turns.length - 1} onClick={() => press.setIssue(turns[at + 1]!)}>{t('press.next')} <ChevronRight {...ICON} /></button>
          <button type="button" className="small ghost icon-button paper-close" onClick={close} aria-label={t('common.close')} title={t('common.close')}><X {...ICON} /></button>
        </header>
        <div className="paper-body" tabIndex={0}>
          {!turn && <p className="empty">{t('press.noIssues')}</p>}
          {turn && <div className="paper-columns">{issueOf(press.papers, turn, order).map((p) => <Article key={p.power} paper={p} looks={looks} />)}</div>}
        </div>
      </div>
    </div>
  )
}

/** Газета 1914 року поверх гри: по випуску на хід */
export function Newspaper(props: Props) {
  useLang()
  return props.press.open ? <Page {...props} /> : null
}
