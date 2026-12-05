import type { Order, Phase } from '../core'

/** Назви фаз для значка у бічній панелі */
export const PHASE_NAMES: Record<Phase, string> = { move: 'ХІД', retreat: 'ВІДСТУП', paint: 'ПОФАРБУВАННЯ', form: 'ФОРМ' }

/** Що гравцю робити в цій фазі: одне речення під значком фази */
export const PHASE_HINTS: Record<Phase, string> = {
  move: 'Віддайте накази своїм юнітам. Без наказу юніт стоїть.',
  retreat: 'Оберіть, куди відступають вибиті юніти. Без вибору юніт знищується.',
  paint: 'Провінції без ЦС, де стоять юніти, перейдуть до їхніх держав.',
  form: 'Будуйте нові юніти на рідних ЦС або приберіть зайві.'
}

/** Кольори стрілок наказів (кольори спільноти) і їхні назви: одне джерело для карти, легенди й панелі наказу */
export const ORDER_LOOK: Record<Order['type'], { color: string; name: string; hint: string }> = {
  hold: { color: '#9aa3b2', name: 'Стоїть', hint: 'Юніт тримає провінцію' },
  move: { color: '#d22', name: 'Мув', hint: 'Рух або атака в сусідню провінцію' },
  relocate: { color: '#e8832a', name: 'Переміщення', hint: 'Рух без атаки, ланцюгом своїх і союзних' },
  supportMove: { color: '#e6c200', name: 'Сапмув', hint: '+1 до атаки свого чи союзного юніта' },
  supportHold: { color: '#2a2', name: 'Сапхолд', hint: '+1 до захисту сусіднього юніта' },
  convoy: { color: '#27c', name: 'Конвой', hint: 'Флот перевозить армію морем' }
}
