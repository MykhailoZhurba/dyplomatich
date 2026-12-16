import { useEffect } from 'react'
import { saveDraft, type DraftData, type DraftRef } from './draftStore'

/** Пише чернетку в localStorage після кожної зміни; без `ref` (спостерігач, адмін-режим) нічого не робить */
export function useDraftSync(ref: DraftRef | null, data: DraftData): void {
  const { game, turn, phase, power } = ref ?? {}
  useEffect(() => {
    if (game === undefined || turn === undefined || phase === undefined || power === undefined) return
    saveDraft(localStorage, { game, turn, phase, power }, data)
    // data збирається з окремих станів: залежності ті самі, що в його полях
  }, [game, turn, phase, power, data.orders, data.betray, data.retreats, data.builds, data.disbands])
}
