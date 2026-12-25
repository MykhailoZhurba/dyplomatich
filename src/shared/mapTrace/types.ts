/** Обведення картинки в карту: спільні типи. Координати всюди в пікселях полотна (довша сторона TRACE_SIZE). */
export type Pt = [number, number]

/** Довша сторона полотна: у цей розмір зводимо будь-яку картинку, щоб значки юнітів і міст мали звичний масштаб */
export const TRACE_SIZE = 1700
/** Товщина межі, намальованої олівцем: ділянки не протікають крізь неї навіть по діагоналі */
export const WALL_WIDTH = 3
/** Дрібніші за це клаптики (дірки в літерах, шум) відходять до сусідньої ділянки */
export const MIN_REGION_AREA = 60

/** Штрих олівця чи гумки: ламана по пікселях; у гумки своя товщина */
export interface Stroke {
  kind: 'wall' | 'erase'
  pts: Pt[]
  width: number
}

/** Позначка гравця. Прив'язана до точки, а не до номера ділянки, тому переживає зміну меж */
export interface Mark {
  at: Pt
  water?: boolean
  /** Земля поза грою: гори, нейтральна країна, поля аркуша. Море важливіше за неї */
  impassable?: boolean
  owner?: string
  supplyCenter?: boolean
  unit?: 'army' | 'fleet'
  name?: string
  nameEn?: string
}

export interface TracePower {
  id: string
  name: string
  nameEn?: string
  color: string
}

/** Чернетка обведення (без самої картинки). Межі щоразу малюються з неї заново. */
export interface TraceDoc {
  v: 1
  width: number
  height: number
  /** Чутливість «Знайти межі» від 0 до 1; null: автоматичних меж немає */
  sensitivity: number | null
  /** Ділянки, менші за цю площу, відходять до сусідів: так зникають літери, значки й шум */
  minArea: number
  strokes: Stroke[]
  marks: Mark[]
  /** Пари точок: їхні ділянки належать одній провінції (острів і берег) */
  joins: [Pt, Pt][]
  powers: TracePower[]
}

/** Картинка в пам'яті: RGBA, по 4 байти на піксель (як ImageData) */
export interface Pixels {
  width: number
  height: number
  data: Uint8ClampedArray
}

/** Поділ полотна на ділянки: labels[y * width + x] це номер ділянки від 0 до count - 1, порожніх пікселів немає */
export interface Regions {
  width: number
  height: number
  count: number
  labels: Int32Array
}

/** Чим є ділянка в грі */
export type Kind = 'land' | 'sea' | 'blocked'

/** Провінція, готова до побудови карти: порядок у масиві збігається з номером у Regions */
export interface TracedProvince {
  id: string
  name: string
  nameEn?: string
  water: boolean
  impassable?: boolean
  owner?: string
  supplyCenter: boolean
  unit?: 'army' | 'fleet'
}
