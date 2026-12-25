/** Чиста логіка газет і ведучого на боці інтерфейсу: без React і DOM */
import type { PowerId } from '../../core'
import { cleanText, PAPER_TEXT_MAX, PAPER_TITLE_MAX, PAPERS_CAP, type Paper } from '../../shared/press'

/** Найменша пауза між двома «Порахувати», щоб подвійний клік не порахував і наступну фазу */
export const FORCE_PAUSE_MS = 700

export interface PaperStore {
  papers: Paper[]
  /** Останній відкритий (прочитаний) випуск */
  seen: number
}

export const EMPTY_PAPERS: PaperStore = { papers: [], seen: 0 }

export const latestTurn = (papers: readonly Paper[]): number => papers.reduce((n, p) => Math.max(n, p.turn), 0)

/** Порція газет від хоста: `reset` замінює, інакше додає. Історія при вході читається як прочитана */
export function addPapers(store: PaperStore, m: { papers: Paper[]; reset?: true; old?: true }): PaperStore {
  const papers = (m.reset ? m.papers : [...store.papers, ...m.papers]).slice(-PAPERS_CAP)
  return { papers, seen: m.reset || m.old ? latestTurn(papers) : store.seen }
}

export const hasUnread = (store: PaperStore): boolean => latestTurn(store.papers) > store.seen

/** Номери ходів, коли виходили газети, від старішого */
export const issueTurns = (papers: readonly Paper[]): number[] => [...new Set(papers.map((p) => p.turn))].sort((a, b) => a - b)

/** Газети одного випуску в порядку держав карти */
export const issueOf = (papers: readonly Paper[], turn: number, order: readonly PowerId[]): Paper[] =>
  papers.filter((p) => p.turn === turn).sort((a, b) => order.indexOf(a.power) - order.indexOf(b.power))

export interface PaperText {
  title: string
  text: string
}

/** Незздана газета держави `power`: живе лише на цьому ПК */
export interface Draft extends PaperText {
  power: PowerId
}

const EMPTY_TEXT: PaperText = { title: '', text: '' }

/** Чи те саме, що зберіг би хост (він обрізає пробіли й прибирає керівні символи) */
const sameAs = (a: PaperText, b: PaperText | undefined): boolean =>
  !!b && cleanText(a.title, PAPER_TITLE_MAX) === b.title && cleanText(a.text, PAPER_TEXT_MAX, true) === b.text

/** Що показує форма: свої незздані правки, інакше здана газета (зокрема товариша по державі) */
export const shownText = (draft: Draft | null, power: PowerId, mine: PaperText | undefined): PaperText =>
  draft && draft.power === power ? draft : (mine ?? EMPTY_TEXT)

/** Правка у формі: збіг зі зданим чи порожнє без зданого означає «правок немає» */
export function editDraft(next: Draft, mine: PaperText | undefined): Draft | null {
  const same = mine ? next.title === mine.title && next.text === mine.text : next.title === '' && next.text === ''
  return same ? null : next
}

/** Після зміни зданої газети: правки, що стали зданими, забуваються */
export const settleDraft = (draft: Draft | null, mine: PaperText | undefined): Draft | null => (draft && sameAs(draft, mine) ? null : draft)

/** Чи є що здавати: обидва поля придатні й відрізняються від уже зданого */
export const canHandIn = (value: PaperText, mine: PaperText | undefined): boolean =>
  cleanText(value.title, PAPER_TITLE_MAX) !== null && cleanText(value.text, PAPER_TEXT_MAX, true) !== null && !sameAs(value, mine)

/** Держави, чиї здані газети ще без оцінки */
export const unratedPowers = (drafts: readonly Paper[]): PowerId[] => drafts.filter((d) => !d.verdict).map((d) => d.power)

/** Стабільність: своя держава перша, решта в порядку карти */
export const stabilityRows = (order: readonly PowerId[], stability: Record<PowerId, number>, own: PowerId | null): { power: PowerId; value: number }[] =>
  order
    .filter((p) => stability[p] !== undefined)
    .sort((a, b) => Number(b === own) - Number(a === own))
    .map((power) => ({ power, value: stability[power]! }))

/** Натиснута «Порахувати»: яку фазу вже послали рахувати і коли */
export interface ForceGuard {
  key: string
  at: number
}

export const canForce = (guard: ForceGuard | null, key: string, now: number): boolean =>
  !guard || (guard.key !== key && now - guard.at >= FORCE_PAUSE_MS)
