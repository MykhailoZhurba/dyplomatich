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
  type: ProvinceType
  supplyCenter: boolean
  /** Початковий власник. ЦС з початковим власником є його рідним ЦС */
  initialOwner?: PowerId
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
}

export type Order =
  | { type: 'hold'; unit: string }
  /** `follows`: ланцюг, тобто юніт заходить у провінцію юніта, який з неї йде. `convoy`: примусово через конвой */
  | { type: 'move'; unit: string; to: Node; follows?: string; convoy?: boolean }
  | { type: 'supportMove'; unit: string; target: string; to: ProvinceId }
  | { type: 'supportHold'; unit: string; target: string }
  | { type: 'convoy'; unit: string; army: string; to: ProvinceId }

export interface PendingRetreat {
  /** Вибитий юніт на старому місці */
  unit: Unit
  /** Провінція, звідки прийшла атака */
  attackFrom: ProvinceId
}

export type VictoryMode = 'majority' | 'last'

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
  nextUnitId: number
  victoryMode: VictoryMode
  winner: PowerId | null
}
