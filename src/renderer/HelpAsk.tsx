import { useState } from 'react'
import type { GameMap, Order, PowerId } from '../core'
import { provOf } from '../core'
import type { HelpStatus } from '../shared/protocol'
import { provinceName, t, useLang } from './i18n'

interface Props {
  map: GameMap
  /** Чернетка наказу юніта, для якого просять допомоги */
  order: Order | undefined
  /** Боти, яких можна просити */
  bots: PowerId[]
  /** Відповідь на вже надіслане прохання для цього юніта */
  asked: HelpStatus | undefined
  onAsk: (bot: PowerId, to?: string) => void
  powerName: (power: PowerId) => string
}

/** Прохання до бота: підтримати атаку на ціль із наказу юніта або (якщо юніт стоїть) його оборону */
export function HelpAsk({ map, order, bots, asked, onAsk, powerName }: Props) {
  useLang()
  const [bot, setBot] = useState('')
  // Переміщення не атакує й не тримає оборону, тож просити допомоги для нього нема про що
  if (!bots.length || order?.type === 'relocate') return null
  const to = order?.type === 'move' ? provOf(order.to) : undefined
  const chosen = bots.includes(bot) ? bot : (bots[0] as PowerId)
  const where = to && map.provinces[to] ? provinceName(map.provinces[to]!) : to
  return (
    <div className="help-ask">
      <h4>{t('help.title')}</h4>
      {asked
        ? <p role="status">{t('help.answer', { power: powerName(asked.bot), reply: t(`help.reply.${asked.reply}`) })}</p>
        : (
          <>
            <p>{to ? t('help.attack', { province: where ?? '' }) : t('help.defend')}</p>
            <div className="row">
              <select aria-label={t('help.title')} value={chosen} onChange={(e) => setBot(e.target.value)}>
                {bots.map((b) => <option key={b} value={b}>{powerName(b)}</option>)}
              </select>
              <button className="small" type="button" onClick={() => onAsk(chosen, to)}>{t('help.ask')}</button>
            </div>
            <p className="hint">{t('help.hint')}</p>
          </>
        )}
    </div>
  )
}
