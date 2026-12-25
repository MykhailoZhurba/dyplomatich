import { useCallback, useEffect, useState } from 'react'
import type { PlayerView } from '../../shared/protocol'
import { addPapers, canForce, EMPTY_PAPERS, hasUnread, latestTurn, settleDraft, type Draft, type ForceGuard } from './pressModel'

/**
 * Газети, незздана чернетка й вікно газети. Живе над NetGame (той перемонтовується щофази),
 * тож нічого з цього не губиться, коли ведучий рахує хід.
 */
export function usePress(view: PlayerView | null) {
  const [store, setStore] = useState(EMPTY_PAPERS)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [open, setOpen] = useState(false)
  /** Номер ходу відкритого випуску */
  const [issue, setIssue] = useState(0)
  const [guard, setGuard] = useState<ForceGuard | null>(null)

  useEffect(() => window.net?.onPapers((m) => setStore((s) => addPapers(s, m))), [])

  // Здану газету підтверджено хостом: правки, що в неї ввійшли, більше не тримаємо
  const mine = view?.press?.mine
  useEffect(() => setDraft((d) => settleDraft(d, mine)), [mine?.title, mine?.text, mine?.photo])

  const latest = latestTurn(store.papers)
  useEffect(() => {
    if (open && latest > store.seen) setStore((s) => ({ ...s, seen: latest }))
  }, [open, latest, store.seen])

  const openPaper = () => {
    setIssue(latest)
    setOpen(true)
  }
  /** true, якщо цю фазу можна слати на розрахунок; тоді вона запам'ятовується */
  const force = (key: string): boolean => {
    const now = Date.now()
    if (!canForce(guard, key, now)) return false
    setGuard({ key, at: now })
    return true
  }
  const reset = useCallback(() => {
    setStore(EMPTY_PAPERS)
    setDraft(null)
    setOpen(false)
    setGuard(null)
  }, [])

  return {
    papers: store.papers,
    unread: hasUnread(store),
    draft,
    setDraft,
    open,
    openPaper,
    closePaper: () => setOpen(false),
    issue,
    setIssue,
    forced: (key: string) => guard?.key === key,
    force,
    reset
  }
}
export type Press = ReturnType<typeof usePress>
