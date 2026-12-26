/** Зв'язка преси (src/shared/press.ts) з хостом: що й кому показати */
import type { PowerId } from '../core'
import { PAPERS_BATCH, publicPaper, type Paper, type PressState } from '../shared/press'
import type { HostMsg, PlayerView } from '../shared/protocol'

interface Reader {
  power: PowerId | null
  leader?: true
}

/** Держави, за які грає хоч одна людина й які не вибули */
export const humanPowers = (seats: readonly Reader[], eliminated: readonly PowerId[]): PowerId[] => [
  ...new Set(seats.flatMap((s) => (s.power && !eliminated.includes(s.power) ? [s.power] : [])))
]

/** Повідомлення з газетами для читача: прихований текст бачать лише своя держава й ведучий. `reset` стирає старі в клієнта */
export function paperMessages(papers: readonly Paper[], reader: Reader, reset: boolean): Extract<HostMsg, { t: 'papers' }>[] {
  const shown = papers.map((p) => (reader.leader || p.power === reader.power ? p : publicPaper(p)))
  const n = Math.max(reset ? 1 : 0, Math.ceil(shown.length / PAPERS_BATCH))
  return Array.from({ length: n }, (_, i) => ({
    t: 'papers' as const,
    papers: shown.slice(i * PAPERS_BATCH, (i + 1) * PAPERS_BATCH),
    ...(reset ? (i === 0 ? { reset: true as const } : { old: true as const }) : {})
  }))
}

/** Що з преси бачить гравець держави `power` (null: без держави): стабільність і власна чернетка без оцінки */
export function pressView(press: PressState, powers: readonly PowerId[], power: PowerId | null): NonNullable<PlayerView['press']> {
  const draft = power ? press.drafts.find((d) => d.power === power) : undefined
  return {
    decay: press.decay,
    stability: Object.fromEntries(powers.map((p) => [p, press.stability[p] as number])),
    ...(draft ? { mine: { title: draft.title, text: draft.text, author: draft.author, ...(draft.photo ? { photo: draft.photo } : {}) } } : {})
  }
}
