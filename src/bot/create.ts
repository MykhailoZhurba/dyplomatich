import { easyBot } from './easy'
import { hardBot } from './hard'
import { mediumBot } from './medium'
import type { Bot, BotLevel } from './types'

/** Усі три рівні бота */
export function createBot(level: BotLevel): Bot {
  if (level === 'easy') return easyBot
  if (level === 'medium') return mediumBot
  if (level === 'hard') return hardBot
  throw new Error('Такого рівня бота немає')
}
