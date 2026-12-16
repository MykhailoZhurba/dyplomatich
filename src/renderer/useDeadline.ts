import { useEffect, useMemo, useState } from 'react'
import type { PlayerView } from '../shared/protocol'
import { clockOffset } from './notify'

/** Скільки лишилось до дедлайну за годинником хоста (мс, від'ємне після дедлайну); null, якщо дедлайну немає. Оновлюється щосекунди */
export function useDeadlineLeft(view: PlayerView): number | null {
  const at = view.deadline?.at
  // Поправка рахується в мить, коли прийшов вигляд, тож затримка мережі потрапляє в похибку лише раз
  const offset = useMemo(() => clockOffset(view.hostNow, Date.now()), [view.hostNow])
  const [, tick] = useState(0)
  useEffect(() => {
    if (at === undefined) return
    const id = window.setInterval(() => tick((n) => n + 1), 1000)
    return () => window.clearInterval(id)
  }, [at])
  return at === undefined ? null : at - (Date.now() + offset)
}
