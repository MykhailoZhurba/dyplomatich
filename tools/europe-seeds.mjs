// Держави, колір і ручні зв'язки карти «Європа». Провінції й моря задає tools/data/photo-seeds.json.

export const POWERS = {
  GBR: { name: 'Велика Британія', color: '#3f6fd0' },
  FRA: { name: 'Франція', color: '#6cc3e6' },
  GER: { name: 'Німеччина', color: '#8a8a8a' },
  AUH: { name: 'Австро-Угорщина', color: '#d9534f' },
  ITA: { name: 'Італія', color: '#4caf6a' },
  OTT: { name: 'Османи', color: '#e0b23a' },
  RUS: { name: 'Росія', color: '#9b59b6' }
}

/** Непрохідні провінції: без сусідів, без ЦС і власника */
export const IMPASSABLE = ['bern']

/** Зв'язки, яких не видно з геометрії (протоки, мости), для армій */
export const EXTRA_ARMY_EDGES = [
  ['copenhagen', 'hamburg'],
  ['copenhagen', 'sweden'],
  ['madrid', 'morocco'],
  ['naples', 'sicily'],
  ['kuban', 'sevastopol'],
  ['corsica', 'sardinia'],
  ['istanbul', 'ankara'],
  ['istanbul', 'izmir']
]

/** Протоки для флоту, які не видно з геометрії (Босфор і Дарданелли) */
export const EXTRA_FLEET_EDGES = [
  ['black_sea', 'aegean'],
  ['azov', 'black_sea'],
  ['channel', 'north_sea'],
  ['channel', 'biscay'],
  ['atlantic_s', 'alboran'],
  ['lion', 'tyrrhenian'],
  ['balearic', 'tyrrhenian'],
  ['tyrrhenian', 'ionian'],
  ['adriatic', 'ionian'],
  ['skagerrak', 'baltic_s'],
  ['norwegian_sea', 'barents']
]

/** Хибні протоки, які знаходить геометрія (острів Готланд тощо) */
export const NOT_STRAITS = ['sweden–riga']
