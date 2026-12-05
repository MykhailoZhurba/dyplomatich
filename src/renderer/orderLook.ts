import type { Order } from '../core'

/** Порядок типів наказу в панелі */
export const ORDER_TYPES: Order['type'][] = ['hold', 'move', 'relocate', 'supportMove', 'supportHold', 'convoy']

/** Кольори стрілок наказів (кольори спільноти): одне джерело для карти, легенди й панелі наказу */
export const ORDER_COLORS: Record<Order['type'], string> = {
  hold: '#9aa3b2',
  move: '#d22',
  relocate: '#e8832a',
  supportMove: '#e6c200',
  supportHold: '#2a2',
  convoy: '#27c'
}
