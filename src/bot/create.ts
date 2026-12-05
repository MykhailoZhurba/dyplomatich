import { easyBot } from './easy'
import type { Bot, BotLevel } from './types'

/** Реалізовані рівні. Середній і Складний додаються в наступних етапах плану */
export function createBot(level: BotLevel): Bot {
  if (level === 'easy') return easyBot
  throw new Error('Цей рівень бота ще не готовий')
}
