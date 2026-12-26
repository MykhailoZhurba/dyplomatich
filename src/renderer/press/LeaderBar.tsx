import type { GameMap, PowerId } from '../../core'
import type { Paper } from '../../shared/press'
import type { PlayerView } from '../../shared/protocol'
import { t, useLang } from '../i18n'
import { pendingPowers } from '../notify'
import { Seal } from '../Seal'
import { unratedPowers } from './pressModel'
import type { Press } from './usePress'

interface Props {
  map: GameMap
  view: PlayerView
  press: Press
  /** Чернетки газет з адмін-даних; undefined, поки вони не прийшли */
  drafts: Paper[] | undefined
  pname: (p: PowerId) => string
}

/** Головна дія ведучого: порахувати фазу, коли він вирішить */
export function LeaderBar({ map, view, press, drafts, pname }: Props) {
  useLang()
  const { phase, turn, winners } = view.state
  if (winners.length || phase === 'paint') return null
  const key = `${turn}-${phase}`
  const missing = pendingPowers(map, view)
  const unrated = phase === 'move' ? unratedPowers(drafts ?? []) : []
  const names = (ps: PowerId[]) => ps.map(pname).join(', ')
  const run = () => {
    const warnings = [
      ...(missing.length ? [t('leader.confirm.missing', { powers: names(missing) })] : []),
      ...(unrated.length ? [t('leader.confirm.unrated', { powers: names(unrated) })] : [])
    ]
    if (warnings.length && !window.confirm([...warnings, t('leader.confirm.ask')].join('\n'))) return
    if (press.force(key)) window.net?.force({ turn, phase })
  }
  return (
    <div className="sidebar-action">
      <button type="button" className="primary" disabled={press.forced(key) || (phase === 'move' && !drafts)} onClick={run}>
        <Seal />{t(`leader.force.${phase}`)}
      </button>
      <p className="hint" role="status">{missing.length ? t('leader.waiting', { powers: names(missing) }) : t('leader.allIn')}</p>
    </div>
  )
}
