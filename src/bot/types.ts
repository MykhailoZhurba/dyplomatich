import type { Build, GameMap, GameState, Order, PowerId, RetreatChoice } from '../core'

export type BotLevel = 'easy' | 'medium' | 'hard'

/** Усе, що бот знає про гру. Стан такий, яким його бачить гравець цієї держави */
export interface BotInput {
  map: GameMap
  power: PowerId
  state: GameState
  /** Зерно на фазу: та сама позиція з тим самим зерном дає ті самі накази */
  seed: number
}

export type BotOutput =
  | { phase: 'move'; orders: Order[]; betray: PowerId[] }
  | { phase: 'retreat'; choices: RetreatChoice[] }
  | { phase: 'form'; builds: Build[]; disbands: string[] }
  /** Фаза без вводу (ПОФАРБУВАННЯ) */
  | { phase: 'none' }

/** Дипломатична дія бота: ті самі дії, що й у повідомленні `ally` протоколу */
export interface AllyAction {
  action: 'propose' | 'accept' | 'decline'
  other: PowerId
}

export interface Bot {
  decide(input: BotInput): BotOutput
  /** Відповіді на пропозиції союзу й власні пропозиції. Рівень «Новачок» лише відповідає */
  diplomacy(input: BotInput): AllyAction[]
}
