import type { Treaty } from './treaty'

export type ProvinceType = 'land' | 'coast' | 'water'
export type UnitType = 'army' | 'fleet'
export type Phase = 'move' | 'retreat' | 'paint' | 'form'
export type PowerId = string
export type ProvinceId = string
/** Місце юніта: id провінції або `провінція/берег` (напр. `spa/nc`), лише для флоту в провінціях із кількома берегами */
export type Node = string

export interface Province {
  id: ProvinceId
  name: string
  /** Англійська назва для англійського інтерфейсу; без неї показується `name` */
  nameEn?: string
  type: ProvinceType
  supplyCenter: boolean
  /** Початковий власник. ЦС з початковим власником є його рідним ЦС */
  initialOwner?: PowerId
  /** Непрохідна провінція (напр. Швейцарія): жоден юніт не може в неї зайти, ребер сусідства немає */
  impassable?: boolean
  /** Картографічні назви берегів за суфіксом вузла (`id/суфікс`); для провінцій із кількома берегами */
  coastNames?: Record<string, { name: string; nameEn?: string }>
}

export interface StartUnit {
  owner: PowerId
  type: UnitType
  at: Node
}

export interface GameMap {
  id: string
  powers: PowerId[]
  provinces: Record<ProvinceId, Province>
  /** Сусідство армій (між провінціями) */
  armyAdj: Record<ProvinceId, ProvinceId[]>
  /** Сусідство флотів (між вузлами, з урахуванням берегів) */
  fleetAdj: Record<Node, Node[]>
  startUnits: StartUnit[]
}

export interface Unit {
  id: string
  owner: PowerId
  type: UnitType
  at: Node
  /** Ім'я юніта (гравець може змінити). У старих станах може бракувати */
  name: string
}

export type Order =
  | { type: 'hold'; unit: string }
  /** Мув (атака). `convoy`: примусово через конвой */
  | { type: 'move'; unit: string; to: Node; convoy?: boolean }
  /**
   * Переміщення: рух без атаки, ніколи нікого не атакує. Якщо в цільовій провінції свій юніт, що сам іде, це ланцюг.
   * Якщо там юніт стоїть, чужий не союзний чи туди йде ще хтось, переміщення не відбувається.
   */
  | { type: 'relocate'; unit: string; to: Node }
  /** Сапмув: лише для свого чи союзного юніта. Ціль підтримки береться з його мува під час розрахунку */
  | { type: 'supportMove'; unit: string; target: string }
  | { type: 'supportHold'; unit: string; target: string }
  | { type: 'convoy'; unit: string; army: string; to: ProvinceId }

export interface PendingRetreat {
  /** Вибитий юніт на старому місці */
  unit: Unit
  /** Провінція, звідки прийшла атака */
  attackFrom: ProvinceId
}

export type VictoryMode = 'majority' | 'last'

/** Союз двох держав (завжди взаємний). `a` < `b` за алфавітом. Таємний, доки одна зі сторін не оголосила його */
export interface Alliance {
  a: PowerId
  b: PowerId
  announced: boolean
}

export interface AllianceProposal {
  from: PowerId
  to: PowerId
}

/**
 * Налаштування партії. Задаються при створенні гри й далі не змінюються.
 * Усе необов'язкове: у старих збереженнях і в «повної гри» об'єкта немає.
 */
export interface GameOptions {
  /** Туман війни: держава бачить лише околиці своїх провінцій і юнітів (`fog.ts`) */
  fog?: boolean
  /** Ліміт ходів: у ФОРМІ ходу, не меншого за ліміт, перемагає лідер за ЦС, а рівність дає нічию. Парне число, бо ФОРМ іде щодругого ходу */
  turnLimit?: number
  /** Держави, прибрані з карти на старті: без юнітів, їхні рідні ЦС нейтральні, наказів від них не чекаємо */
  removed?: PowerId[]
  /** Тиждень, з якого починається календар: хід 1 = цей тиждень від 28 липня 1914 (типово 1) */
  startWeek?: number
}

export interface GameState {
  turn: number
  phase: Phase
  /** Яка фаза йде після наступного ХОДУ */
  afterMove: 'paint' | 'form'
  units: Unit[]
  owners: Record<ProvinceId, PowerId | null>
  /** Кількість ЦС кожної держави на кінець попереднього ФОРМУ: ліміт юнітів */
  scSnapshot: Record<PowerId, number>
  eliminated: PowerId[]
  retreats: PendingRetreat[]
  alliances: Alliance[]
  proposals: AllianceProposal[]
  /** Договори з пунктами (CLAUDE.md, 2.8). У старих збереженнях і в новій грі поля немає */
  treaties?: Treaty[]
  nextTreatyId?: number
  nextUnitId: number
  victoryMode: VictoryMode
  /** Переможці: одна держава або група союзників. Порожньо, доки гру не виграно */
  winners: PowerId[]
  /** Нічия: гру завершено, `winners` це всі держави, що ділять перше місце (за ліміту ходів) */
  drawn?: true
  /** Держави, що проголосували за нічию за згодою (2.9). Голос діє, доки його не відкликали; публічний */
  drawVotes?: PowerId[]
  options?: GameOptions
}
