import { easyBot } from './easy'
import { hardBot } from './hard'
import { mediumBot } from './medium'
import { veteranBot } from './veteran'
import type { Bot, BotLevel } from './types'

/** Усі рівні бота */
export function createBot(level: BotLevel): Bot {
  if (level === 'easy') return easyBot
  if (level === 'medium') return mediumBot
  if (level === 'hard') return hardBot
  if (level === 'veteran') return veteranBot
  throw new Error('Такого рівня бота немає')
}
