import type { ReactNode } from 'react'
import type { PowerId } from '../../core'
import type { PlayerView } from '../../shared/protocol'
import { PAPER_TEXT_MAX, PAPER_TITLE_MAX } from '../../shared/press'
import { can } from '../../shared/roles'
import { safe, t, useLang } from '../i18n'
import { Seal } from '../Seal'
import { canHandIn, editDraft, shownText, stabilityRows, type PaperText } from './pressModel'
import { ReadButton } from './ReadButton'
import type { Press } from './usePress'

interface Props {
  view: PlayerView
  press: Press
  order: readonly PowerId[]
  pname: (p: PowerId) => string
  pcolor: (p: PowerId) => string
  icon: (p: PowerId, size?: number) => ReactNode
}

function Stability({ view, order, pname, pcolor, icon }: Omit<Props, 'press'>) {
  const data = view.press
  if (!data) return null
  const own = view.yourPower
  return (
    <section className="card">
      <h3>{t('press.stability')}</h3>
      <ul className="stability">
        {stabilityRows(order, data.stability, own).map(({ power, value }) => (
          <li key={power} className={power === own ? 'mine' : undefined}>
            {icon(power)}
            <span className="name">{pname(power)}</span>
            <span className="bar" aria-hidden="true"><span style={{ width: `${value}%`, background: pcolor(power) }} /></span>
            <span className="num">{value}<small> / 100</small></span>
          </li>
        ))}
      </ul>
      {data.decay > 0 && <p className="hint">{t('press.decayHint', { n: data.decay })}</p>}
      <p className="hint">{t('press.noEffect')}</p>
    </section>
  )
}

function ReadOnly({ paper }: { paper: PaperText & { author: string } }) {
  return (
    <div className="paper-preview">
      <h4>{safe(paper.title)}</h4>
      <p>{safe(paper.text)}</p>
      <small>{safe(paper.author)}</small>
    </div>
  )
}

/** Газета своєї держави: форма для президента й міністра культури, решті лише перегляд */
function Editor({ view, press, power }: { view: PlayerView; press: Press; power: PowerId }) {
  const me = view.players.find((p) => p.id === view.you)
  const mine = view.press?.mine
  const writes = !!me && can(me, 'press')
  if (view.state.winners.length || view.state.eliminated.includes(power)) return null
  const phase = view.state.phase === 'move'
  if (!writes || !phase) {
    return (
      <section className="card">
        <h3>{t('press.own')}</h3>
        {mine && <ReadOnly paper={mine} />}
        <p className="hint">{phase ? t('press.whoWrites') : t('press.movePhase')}</p>
      </section>
    )
  }
  const value = shownText(press.draft, power, mine)
  const dirty = press.draft?.power === power
  const edit = (patch: Partial<PaperText>) => press.setDraft(editDraft({ power, title: value.title, text: value.text, ...patch }, mine))
  const withdraw = () => {
    // текст лишається у формі, щоб його можна було виправити й здати знову
    press.setDraft({ power, title: value.title, text: value.text })
    window.net?.paper(null)
  }
  return (
    <section className="card paper-form">
      <h3>{t('press.own')}</h3>
      <label>{t('press.headline')}<input value={value.title} maxLength={PAPER_TITLE_MAX} onChange={(e) => edit({ title: e.target.value })} /></label>
      <label>{t('press.text')}<textarea value={value.text} rows={8} maxLength={PAPER_TEXT_MAX} onChange={(e) => edit({ text: e.target.value })} /></label>
      <p className="hint paper-count">{value.text.length} / {PAPER_TEXT_MAX}</p>
      <button type="button" className="primary" disabled={!canHandIn(value, mine)} onClick={() => window.net?.paper({ title: value.title, text: value.text })}>
        <Seal size={28} /> {mine ? t('press.update') : t('press.submit')}
      </button>
      {mine && <p className="hint" role="status">{dirty ? t('press.unsent') : t('press.submitted')}</p>}
      {mine && <button type="button" className="small ghost" onClick={withdraw}>{t('press.withdraw')}</button>}
    </section>
  )
}

/** Вкладка «Газети» гравця */
export function PressPage(props: Props) {
  useLang()
  const { view, press } = props
  return (
    <>
      <section className="card"><ReadButton press={press} /></section>
      {view.yourPower && !view.spectator && <Editor view={view} press={press} power={view.yourPower} />}
      <Stability {...props} />
    </>
  )
}
