/**
 * Газети та стабільність у грі з ведучим. Чисті незмінні функції: без Node, Electron і React.
 * Стабільність це лише число: на правила рушія вона не впливає.
 */
import type { PowerId } from '../core'
import { isPhoto } from './pressPhotos'

export const PAPER_TITLE_MAX = 80
export const PAPER_TEXT_MAX = 1500
export const PAPER_NOTE_MAX = 300
export const POINTS_MAX = 20
export const DECAY_MAX = 20
export const DECAY_DEFAULT = 5
export const STABILITY_START = 50
export const STABILITY_MAX = 100
export const PAPERS_CAP = 300
/** Газет в одному повідомленні хоста, щоб кадр через реле лишався коротшим за ліміт */
export const PAPERS_BATCH = 10
const AUTHOR_MAX = 32

export interface Verdict {
  points: number
  /** не пустити в друк */
  hidden?: true
  note?: string
}

/** Те, що пише автор */
export interface PaperBody {
  title: string
  text: string
  /** id архівного фото (`pressPhotos.ts`) */
  photo?: string
}

export interface Paper extends PaperBody {
  turn: number
  power: PowerId
  /** нікнейм автора */
  author: string
  verdict?: Verdict
}

export interface PressState {
  decay: number
  /** 0..100, для кожної держави карти */
  stability: Record<PowerId, number>
  /** Поточний хід, щонайбільше одна газета на державу */
  drafts: Paper[]
  /** Від старіших до новіших, не більше `PAPERS_CAP` */
  published: Paper[]
  /** Стабільність на початок ходу: для відкату */
  starts: Record<number, Record<PowerId, number>>
}

export const newPress = (powers: readonly PowerId[]): PressState => ({
  decay: DECAY_DEFAULT,
  stability: Object.fromEntries(powers.map((p) => [p, STABILITY_START])),
  drafts: [],
  published: [],
  starts: {}
})

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
export const isIntIn = (x: unknown, min: number, max: number): x is number => Number.isInteger(x) && (x as number) >= min && (x as number) <= max
const clamp = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n))

/** Обрізаний текст без керівних символів (`multiline` лишає переноси рядків). null, якщо порожній чи довший за `max` */
export function cleanText(raw: unknown, max: number, multiline = false): string | null {
  if (typeof raw !== 'string') return null
  const text = raw.replace(/\r\n?/g, '\n').replace(/\p{Cc}/gu, (c) => (multiline && c === '\n' ? c : '')).trim()
  return text.length > 0 && text.length <= max ? text : null
}

/** Оцінка ведучого: бали 0..POINTS_MAX, нотатка до PAPER_NOTE_MAX, «не в друк». Недійсне дає null */
export function parseVerdict(raw: unknown): Verdict | null {
  if (!isObj(raw) || !isIntIn(raw['points'], 0, POINTS_MAX)) return null
  const { note, hidden } = raw
  if (note !== undefined && typeof note !== 'string') return null
  if (hidden !== undefined && typeof hidden !== 'boolean') return null
  const trimmed = (note ?? '').trim()
  if (trimmed.length > PAPER_NOTE_MAX) return null
  return { points: raw['points'], ...(hidden ? { hidden: true as const } : {}), ...(trimmed ? { note: trimmed } : {}) }
}

function withoutVerdict(paper: Paper): Paper {
  const bare = { ...paper }
  delete bare.verdict
  return bare
}

/** Чи однаковий зміст двох газет: заголовок, текст і фото */
export const sameBody = (a: PaperBody, b: PaperBody): boolean => a.title === b.title && a.text === b.text && a.photo === b.photo

/** Нова чи замінена газета держави. Оцінка лишається, лише якщо зміст той самий */
export function submitPaper(press: PressState, paper: Paper): PressState {
  const old = press.drafts.find((d) => d.power === paper.power)
  const fresh = withoutVerdict(paper)
  const keep = old?.verdict && sameBody(old, paper) ? { verdict: old.verdict } : {}
  return { ...press, drafts: [...press.drafts.filter((d) => d.power !== paper.power), { ...fresh, ...keep }] }
}

export const withdrawPaper = (press: PressState, power: PowerId): PressState => ({ ...press, drafts: press.drafts.filter((d) => d.power !== power) })

export function reviewPaper(press: PressState, power: PowerId, verdict: Verdict | null): PressState {
  if (!press.drafts.some((d) => d.power === power)) throw new Error('Газети немає')
  const drafts = press.drafts.map((d) => {
    if (d.power !== power) return d
    return verdict ? { ...d, verdict } : withoutVerdict(d)
  })
  return { ...press, drafts }
}

export function setStability(press: PressState, power: PowerId, value: number): PressState {
  if (!isIntIn(value, 0, STABILITY_MAX)) throw new Error('Стабільність: ціле число від 0 до 100')
  return { ...press, stability: { ...press.stability, [power]: value } }
}

export function setDecay(press: PressState, decay: number): PressState {
  if (!isIntIn(decay, 0, DECAY_MAX)) throw new Error(`Зменшення стабільності: ціле число від 0 до ${DECAY_MAX}`)
  return { ...press, decay }
}

/** Вихід газет ходу: стабільність активних держав зменшується на `decay` і росте на бали, чернетки йдуть у друк */
export function publish(press: PressState, turn: number, active: readonly PowerId[]): PressState {
  const stability = { ...press.stability }
  for (const power of active) {
    const points = press.drafts.find((d) => d.power === power)?.verdict?.points ?? 0
    stability[power] = clamp((stability[power] ?? STABILITY_START) - press.decay + points, 0, STABILITY_MAX)
  }
  return {
    ...press,
    stability,
    drafts: [],
    published: [...press.published, ...press.drafts.map((d) => ({ ...d, turn }))].slice(-PAPERS_CAP),
    starts: { ...press.starts, [turn]: press.stability }
  }
}

/** Відкат до початку фази `phase` ходу `turn`: якщо газети наступного після збережених ходу вже вийшли, повертаємо їх у чернетки */
export function rollbackPress(press: PressState, turn: number, phase: string): PressState {
  // у фазі ХІД газети цього ходу ще не вийшли, пізніші фази вже після виходу
  const kept = phase === 'move' ? turn - 1 : turn
  const start = press.starts[kept + 1]
  if (!start) return press
  return {
    ...press,
    stability: start,
    published: press.published.filter((p) => p.turn <= kept),
    drafts: press.published.filter((p) => p.turn === kept + 1),
    starts: Object.fromEntries(Object.entries(press.starts).filter(([t]) => Number(t) <= kept))
  }
}

/** Прихована газета без заголовка, тексту й фото (оцінка лишається) */
export function publicPaper(p: Paper): Paper {
  if (!p.verdict?.hidden) return p
  const bare = { ...p, title: '', text: '' }
  delete bare.photo
  return bare
}

const cut = (x: unknown, max: number): string => (typeof x === 'string' ? x.slice(0, max) : '')

/** Газета зі збереження: невідома держава чи зламана форма дають null, довгі рядки обрізаються */
function sanitizePaper(raw: unknown, powers: readonly PowerId[]): Paper | null {
  if (!isObj(raw) || !powers.includes(raw['power'] as PowerId) || !isIntIn(raw['turn'], 0, Number.MAX_SAFE_INTEGER)) return null
  if (typeof raw['title'] !== 'string' || typeof raw['text'] !== 'string' || typeof raw['author'] !== 'string') return null
  const v = raw['verdict']
  const verdict = isObj(v) && typeof v['points'] === 'number'
    ? parseVerdict({ points: clamp(Math.round(v['points']) || 0, 0, POINTS_MAX), note: cut(v['note'], PAPER_NOTE_MAX), hidden: v['hidden'] === true })
    : null
  return {
    turn: raw['turn'],
    power: raw['power'] as PowerId,
    title: cut(raw['title'], PAPER_TITLE_MAX),
    text: cut(raw['text'], PAPER_TEXT_MAX),
    author: cut(raw['author'], AUTHOR_MAX),
    ...(isPhoto(raw['photo']) ? { photo: raw['photo'] } : {}),
    ...(verdict ? { verdict } : {})
  }
}

const sanitizeStability = (raw: unknown, powers: readonly PowerId[]): Record<PowerId, number> =>
  Object.fromEntries(
    powers.map((p) => {
      const n = isObj(raw) ? raw[p] : undefined
      return [p, typeof n === 'number' && Number.isFinite(n) ? clamp(Math.round(n), 0, STABILITY_MAX) : STABILITY_START]
    })
  )

/** Стан преси зі збереження: не та форма дає новий, решта виправляється */
export function sanitizePress(raw: unknown, powers: readonly PowerId[]): PressState {
  if (!isObj(raw) || typeof raw['decay'] !== 'number' || !isObj(raw['stability']) || !Array.isArray(raw['drafts']) || !Array.isArray(raw['published']) || !isObj(raw['starts'])) return newPress(powers)
  const papers = (xs: unknown[]): Paper[] => xs.flatMap((x) => sanitizePaper(x, powers) ?? [])
  // одна чернетка на державу: пізніша перемагає
  const drafts = [...new Map(papers(raw['drafts']).map((d) => [d.power, d])).values()]
  return {
    decay: clamp(Math.round(raw['decay']) || 0, 0, DECAY_MAX),
    stability: sanitizeStability(raw['stability'], powers),
    drafts,
    published: papers(raw['published']).slice(-PAPERS_CAP),
    starts: Object.fromEntries(Object.entries(raw['starts']).filter(([t]) => Number.isInteger(Number(t))).map(([t, s]) => [Number(t), sanitizeStability(s, powers)]))
  }
}
