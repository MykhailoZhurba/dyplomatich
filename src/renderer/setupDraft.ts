import { parseGameSetup, scenarioOf, type GameMap, type GameOptions, type GameSetup, type PowerId, type Scenario, type VictoryMode } from '../core'

/** Що вибрано в панелі «Налаштування партії», доки гру не розпочато */
export interface SetupDraft {
  victoryMode: VictoryMode
  /** `null`: без ліміту ходів */
  turnLimit: number | null
  startWeek: number
  /** Держави, що їх прибрано з карти (решта незайнятих лишається нейтральною) */
  removed: PowerId[]
  /** Туман війни: поле лишено для окремого PR, у панелі його ще немає */
  fog?: boolean
}

export const DEFAULT_DRAFT: SetupDraft = { victoryMode: 'majority', turnLimit: null, startWeek: 1, removed: [] }

/** Налаштування партії з чернетки; прибрані держави, зайняті гравцями чи ботами (`claimed`), відкидаються */
export function draftOptions(draft: SetupDraft, claimed: readonly PowerId[] = []): GameOptions {
  const removed = draft.removed.filter((p) => !claimed.includes(p))
  return {
    ...(draft.fog ? { fog: true } : {}),
    ...(draft.turnLimit !== null ? { turnLimit: draft.turnLimit } : {}),
    ...(removed.length ? { removed } : {}),
    ...(draft.startWeek !== 1 ? { startWeek: draft.startWeek } : {})
  }
}

/** Сценарій заповнює ліміт, старт і прибрані держави; режим перемоги й туман лишаються як були */
export function applyScenario(draft: SetupDraft, scenario: Scenario): SetupDraft {
  const o = scenario.options
  return { ...draft, turnLimit: o.turnLimit ?? null, startWeek: o.startWeek ?? 1, removed: [...(o.removed ?? [])] }
}

/** Який сценарій зараз вибрано (`undefined`: власні налаштування) */
export const draftScenario = (map: GameMap, draft: SetupDraft): Scenario | undefined => scenarioOf(map, draftOptions(draft))

/** Готові налаштування для старту або текст помилки (українською, його перекладає `tr`) */
export function draftToSetup(map: GameMap, draft: SetupDraft, claimed: readonly PowerId[] = []): { ok: true; setup: GameSetup } | { ok: false; error: string } {
  const r = parseGameSetup({ victoryMode: draft.victoryMode, options: draftOptions(draft, claimed) }, map.powers)
  return r
}
