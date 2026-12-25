import { useState, type ReactNode } from 'react'
import type { Clause, GameMap, GameState, PowerId, Treaty } from '../core'
import { MAX_CLAUSES, visibleTreaties } from '../core'
import { provinceName, t, useLang } from './i18n'
import { addClause, claimableProvinces, DEFAULT_NON_AGGRESSION_TURNS, groupTreaties, removeClause, validUntil } from './treatyDraft'
import { ICON } from './icon'
import { Seal } from './Seal'
import { ArrowLeftRight, X } from 'lucide-react'

type ClaimSide = 'mine' | 'theirs'

interface Props {
  map: GameMap
  /** Стан гри: договори беремо звідси за правилом видимості для `power` (у гравця він уже відфільтрований) */
  state: GameState
  /** Від імені якої держави діємо; у локальній грі на одному ПК це вибір у панелі (`actors`) */
  power: PowerId
  /** З ким можна укладати договори */
  others: PowerId[]
  pname: (p: PowerId) => string
  icon: (p: PowerId, size?: number) => ReactNode
  /** Локальна гра на одному ПК: можна вибрати, від чийого імені діємо */
  actors?: PowerId[]
  onActor?: (p: PowerId) => void
  /** Лише перегляд: роль гравця не веде дипломатії */
  readOnly?: boolean
  onPropose: (from: PowerId, to: PowerId, clauses: Clause[]) => void
  onAccept: (me: PowerId, t: Treaty) => void
  onDecline: (me: PowerId, t: Treaty) => void
  onCancel: (me: PowerId, t: Treaty) => void
  onAnnounce: (me: PowerId, t: Treaty) => void
}

/** Текст пункту договору для показу гравцеві */
export function clauseLabel(map: GameMap, c: Clause, pname: (p: PowerId) => string): string {
  if (c.t === 'nonAggression') return t('treaty.clause.nonAggression', { until: c.until })
  const p = map.provinces[c.province]
  return t('treaty.clause.claim', { province: p ? provinceName(p) : c.province, power: pname(c.by) })
}

/** Договори з пунктами: форма пропозиції, вхідні пропозиції та список чинних договорів. Лежить у панелі союзів */
export function TreatyPanel({ map, state, power, others, pname, icon, actors, onActor, readOnly, onPropose, onAccept, onDecline, onCancel, onAnnounce }: Props) {
  useLang()
  const partners = others.filter((o) => o !== power)
  const [partner, setPartner] = useState<PowerId>(partners[0] ?? '')
  const [draft, setDraft] = useState<Clause[]>([])
  const [until, setUntil] = useState(state.turn + DEFAULT_NON_AGGRESSION_TURNS)
  const [claimProvince, setClaimProvince] = useState('')
  const [side, setSide] = useState<ClaimSide>('mine')
  const provinces = claimableProvinces(map, provinceName)
  const to = partners.includes(partner) ? partner : (partners[0] ?? '')
  const claimId = claimProvince || provinces[0]?.id || ''
  const groups = groupTreaties(power, visibleTreaties(state, power))
  const full = draft.length >= MAX_CLAUSES

  const propose = () => {
    if (!to || draft.length === 0) return
    onPropose(power, to, draft)
    setDraft([])
  }
  const counterparty = (x: Treaty): PowerId => (x.a === power ? x.b : x.a)

  const card = (x: Treaty, controls: ReactNode) => (
    <div className="alliance treaty" key={x.id}>
      <div className="who">
        {icon(x.a, 16)} {pname(x.a)} <ArrowLeftRight {...ICON} /> {icon(x.b, 16)} {pname(x.b)}
        <span className="tag">{x.status === 'proposed' ? t('treaty.proposal') : x.announced ? t('treaty.announced') : t('treaty.secret')}</span>
      </div>
      <ul className="log">{x.clauses.map((c, i) => <li key={i}>{clauseLabel(map, c, pname)}</li>)}</ul>
      {x.violations.length > 0 && (
        <>
          <p className="hint">{t('treaty.violations')}</p>
          <ul className="log">{x.violations.map((v, i) => <li key={i}>{t('treaty.violation', { turn: v.turn, power: pname(v.by), clause: clauseLabel(map, v.clause, pname) })}</li>)}</ul>
        </>
      )}
      {!readOnly && <div className="row">{controls}</div>}
    </div>
  )

  return (
    <div className="treaties">
      <h4>{t('treaty.title')}</h4>
      <p className="hint">{t('treaty.hint')}</p>
      {actors && (
        <div className="row">
          <select value={power} aria-label={t('treaty.title')} onChange={(e) => onActor?.(e.target.value)}>
            {actors.map((p) => <option key={p} value={p}>{pname(p)}</option>)}
          </select>
        </div>
      )}
      {!readOnly && partners.length > 0 && (
        <div className="treaty-form">
          <div className="row">
            <label>{t('treaty.with')} <select value={to} onChange={(e) => setPartner(e.target.value)}>
              {partners.map((p) => <option key={p} value={p}>{pname(p)}</option>)}
            </select></label>
          </div>
          <div className="row">
            <label>{t('treaty.addNonAggression')} <input type="number" className="num-input" min={state.turn} value={until} onChange={(e) => setUntil(Number(e.target.value))} /></label>
            <button className="small" disabled={full || !validUntil(until, state.turn)} onClick={() => setDraft(addClause(draft, { t: 'nonAggression', until }))}>{t('treaty.add')}</button>
          </div>
          <div className="row">
            <label>{t('treaty.addClaim')} <select value={claimId} onChange={(e) => setClaimProvince(e.target.value)}>
              {provinces.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select></label>
            <select value={side} onChange={(e) => setSide(e.target.value as ClaimSide)} aria-label={t('treaty.addClaim')}>
              <option value="mine">{t('treaty.claimMine')}</option>
              <option value="theirs">{t('treaty.claimTheirs')}</option>
            </select>
            <button className="small" disabled={full || !claimId || !to} onClick={() => setDraft(addClause(draft, { t: 'claim', province: claimId, by: side === 'mine' ? power : to }))}>{t('treaty.add')}</button>
          </div>
          {draft.length > 0 && (
            <ul className="log">
              {draft.map((c, i) => (
                <li key={i}>{clauseLabel(map, c, pname)} <button className="small ghost icon-button" aria-label={t('treaty.remove')} title={t('treaty.remove')} onClick={() => setDraft(removeClause(draft, i))}><X {...ICON} /></button></li>
              ))}
            </ul>
          )}
          {full && <p className="hint">{t('treaty.maxClauses', { max: MAX_CLAUSES })}</p>}
          <div className="row">
            <button className="small" disabled={draft.length === 0 || !to} title={draft.length === 0 ? t('treaty.needClause') : undefined} onClick={propose}>{t('treaty.propose')}</button>
          </div>
        </div>
      )}
      {groups.incoming.map((x) => card(x, <>
        <span className="hint">{t('treaty.proposesTreaty', { power: pname(x.proposedBy) })}</span>
        <button className="small" onClick={() => onAccept(power, x)}><Seal size={22} />{t('treaty.accept')}</button>
        <button className="small danger" onClick={() => onDecline(power, x)}>{t('treaty.decline')}</button>
      </>))}
      {groups.outgoing.map((x) => card(x, <>
        <span className="hint">{t('treaty.waiting', { power: pname(counterparty(x)) })}</span>
        <button className="small danger" onClick={() => onCancel(power, x)}>{t('treaty.cancel')}</button>
      </>))}
      {groups.active.map((x) => card(x, x.a === power || x.b === power
        ? <>
            {!x.announced && <button className="small" onClick={() => onAnnounce(power, x)}>{t('treaty.announce')}</button>}
            <button className="small danger" onClick={() => onCancel(power, x)}>{t('treaty.cancel')}</button>
          </>
        : null))}
      {groups.incoming.length + groups.outgoing.length + groups.active.length === 0 && <p className="empty">{t('treaty.none')}</p>}
    </div>
  )
}
