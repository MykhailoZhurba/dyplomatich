import type { Clause, FoundViolation, GameMap, GameState, PowerId, Treaty } from '../core'
import { acceptTreaty, announceTreaty, cancelTreaty, declineTreaty, proposeTreaty } from '../core'
import type { ClientMsg } from '../shared/protocol'

type TreatyMsg = Extract<ClientMsg, { t: 'treaty' }>

/**
 * Дія гравця `me` над договорами. Хост уже розібрав повідомлення (форма), тут перевіряється зміст:
 * держава існує, договір справді з цією державою, а правила рушія кидають помилку самі.
 */
export function applyTreatyMsg(map: GameMap, state: GameState, me: PowerId, msg: TreatyMsg): GameState {
  if (state.winners.length) throw new Error('Гру завершено')
  if (!map.powers.includes(msg.other)) throw new Error('Такої держави немає')
  if (msg.action === 'propose') return proposeTreaty(map, state, me, msg.other, msg.clauses ?? [])
  const t = (state.treaties ?? []).find((x) => x.id === msg.id)
  if (!t || (t.a !== me && t.b !== me) || (t.a === me ? t.b : t.a) !== msg.other) throw new Error('Такого договору немає')
  const id = t.id
  if (msg.action === 'accept') return acceptTreaty(state, me, id)
  if (msg.action === 'decline') return declineTreaty(state, me, id)
  if (msg.action === 'cancel') return cancelTreaty(state, me, id)
  return announceTreaty(state, me, id)
}

export interface ViolationReport {
  text: string
  /** Договір оголошено: рядок іде в загальний журнал. Інакше його бачать лише сторони */
  public: boolean
  parties: [PowerId, PowerId]
}

const clauseNote = (c: Clause, provinceName: (id: string) => string): string => (c.t === 'nonAggression' ? 'ненапад' : `провінція ${provinceName(c.province)}`)

/** Рядки про нові порушення: «Франція порушила договір з Німеччиною (ненапад)» */
export function violationReports(
  state: GameState,
  fresh: readonly FoundViolation[],
  label: (p: PowerId) => string,
  provinceName: (id: string) => string
): ViolationReport[] {
  return fresh.flatMap((v) => {
    const t: Treaty | undefined = (state.treaties ?? []).find((x) => x.id === v.treatyId)
    if (!t) return []
    const victim = t.a === v.violator ? t.b : t.a
    return [{
      text: `${label(v.violator)} порушила договір з ${label(victim)} (${clauseNote(v.clause, provinceName)})`,
      public: t.announced,
      parties: [t.a, t.b]
    }]
  })
}
