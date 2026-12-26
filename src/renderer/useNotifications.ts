import { useEffect, useRef } from 'react'
import type { GameMap } from '../core'
import { CHAT_SYSTEM, type ChatMessage, type PlayerView } from '../shared/protocol'
import { alertEvents } from './alerts'
import { clockOffset, deadlineWarning, detectViewEvents, freshPrivateMessages, type NotifyEvent } from './notify'

/** Замість держави відправника, коли пише ведучий: `name` перетворює це на «Ведучий» */
export const LEADER_NAME = 'leader'
/** Як часто перевіряємо наближення дедлайну */
const DEADLINE_CHECK_MS = 30_000

/**
 * Сповіщення про події мережевої гри (новий хід, приватне повідомлення, «лишились лише ви», дедлайн).
 * Живе над NetGame, який перемонтовується щофази, тож пам'ятає попередній вигляд сам.
 * Що саме є подією, вирішує чиста `notify.ts`; показ лише коли вікно не у фокусі, див. `alerts.ts`.
 */
export function useNotifications(view: PlayerView | null, map: GameMap | null, messages: ChatMessage[], name: (power: string) => string): void {
  const prev = useRef<PlayerView | null>(null)
  const offset = useRef(0)
  const warned = useRef<number | null>(null)
  const seen = useRef(new Set<number>())
  const nameRef = useRef(name)
  nameRef.current = name

  useEffect(() => {
    if (!view) {
      prev.current = null
      return
    }
    offset.current = clockOffset(view.hostNow, Date.now())
    if (map) alertEvents(detectViewEvents(prev.current, view, map), nameRef.current)
    prev.current = view
  }, [view, map])

  useEffect(() => {
    if (!view) return
    const leader = view.players.some((p) => p.id === view.you && p.leader)
    const fresh = freshPrivateMessages(messages, leader ? CHAT_SYSTEM : view.yourPower, seen.current, Date.now() + offset.current, view.you)
    for (const m of messages) seen.current.add(m.id)
    alertEvents(fresh.map((m): NotifyEvent => ({ kind: 'chat', from: m.leader ? LEADER_NAME : m.from, text: m.text })), nameRef.current)
  }, [messages, view])

  useEffect(() => {
    if (!view?.deadline || !map) return
    const check = () => {
      const e = deadlineWarning(map, view, Date.now() + offset.current, warned.current)
      if (!e || !view.deadline) return
      warned.current = view.deadline.at
      alertEvents([e], nameRef.current)
    }
    check()
    const id = window.setInterval(check, DEADLINE_CHECK_MS)
    return () => window.clearInterval(id)
  }, [view, map])
}
