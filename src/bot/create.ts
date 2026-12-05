import { easyBot } from './easy'
import { mediumBot } from './medium'
import type { Bot, BotLevel } from './types'

/** Реалізовані рівні. Складний додається в наступних етапах плану */
export function createBot(level: BotLevel): Bot {
  if (level === 'easy') return easyBot
  if (level === 'medium') return mediumBot
  throw new Error('Цей рівень бота ще не готовий')
}
