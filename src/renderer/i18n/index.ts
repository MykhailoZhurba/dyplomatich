import { useSyncExternalStore } from 'react'
import { en } from './en'
import { translateMessage } from './messages'
import { uk, type Key } from './uk'
import type { GameMap, Node } from '../../core/types'
import { parseDefaultUnitName } from '../../core/unitNames'
import { censor } from '../../shared/banwords'

export type Lang = 'uk' | 'en'
export type { Key }
export const LANGS: readonly Lang[] = ['uk', 'en']
const STORAGE_KEY = 'lang'

const DICTS: Record<Lang, Record<Key, string>> = { uk, en }

const readStored = (): Lang => {
  try {
    const v = typeof localStorage === 'undefined' ? null : localStorage.getItem(STORAGE_KEY)
    return v === 'en' ? 'en' : 'uk'
  } catch {
    return 'uk'
  }
}

let current: Lang = readStored()
const listeners = new Set<() => void>()

export const getLang = (): Lang => current

export function setLang(lang: Lang): void {
  if (lang === current) return
  current = lang
  try {
    localStorage.setItem(STORAGE_KEY, lang)
  } catch {
    // сховище недоступне: мова діє лише до закриття
  }
  if (typeof document !== 'undefined') document.documentElement.lang = lang
  listeners.forEach((l) => l())
}

const STREAMER_KEY = 'streamer-mode'
let streamer = (() => {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(STREAMER_KEY) === '1'
  } catch {
    return false
  }
})()

/** Режим стрімера: чужі нікнейми, чат і назви юнітів показуються з прихованими образами. Вимкнений за замовчуванням */
export const getStreamer = (): boolean => streamer

export function setStreamer(on: boolean): void {
  if (on === streamer) return
  streamer = on
  try {
    localStorage.setItem(STREAMER_KEY, on ? '1' : '0')
  } catch {
    // сховище недоступне: режим діє лише до закриття
  }
  listeners.forEach((l) => l())
}

/** Текст від гравців (нікнейм, чат, назва юніта) для показу: у режимі стрімера образи замінюються зірочками */
export const safe = (text: string): string => (streamer ? censor(text) : text)

/** Підписка на зміну мови й режиму стрімера: компонент перемальовується одразу, без перезапуску */
export function useLang(): Lang {
  useSyncExternalStore((cb) => {
    listeners.add(cb)
    return () => listeners.delete(cb)
  }, () => `${current}${streamer ? '+s' : ''}`, () => 'uk')
  return current
}

/** Переклад за ключем; `{name}` у рядку замінюється значенням із params */
export function t(key: Key, params?: Record<string, string | number>): string {
  const text = DICTS[current][key] ?? DICTS.uk[key]
  return params ? text.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m)) : text
}

/** Назва вбудованої карти за id */
export const mapTitle = (id: string): string => DICTS[current][`map.${id}` as Key] ?? id

/** Назва провінції в поточній мові; без англійської назви лишається українська */
export const provinceName = (p: { name: string; nameEn?: string }): string => (current === 'en' && p.nameEn) || p.name

/**
 * Назва берега вузла `провінція/суфікс` у поточній мові: картографічна з даних карти (`coastNames`),
 * без неї перше море поруч («берег — Баренцове море»), інакше сам суфікс
 */
export function coastName(map: GameMap, node: Node): string {
  const [id = '', suffix = ''] = node.split('/')
  const c = map.provinces[id]?.coastNames?.[suffix]
  if (c) return (current === 'en' && c.nameEn) || c.name
  const sea = (map.fleetAdj[node] ?? []).map((n) => map.provinces[n.split('/')[0] ?? '']).find((p) => p?.type === 'water')
  return sea ? t('node.coastSea', { sea: provinceName(sea) }) : suffix
}

/** Назва вузла: провінція, а для берега ще й його назва («Петербург, Мурманський берег») */
export function nodeName(map: GameMap, node: Node): string {
  const [id = '', suffix] = node.split('/')
  const p = map.provinces[id]
  if (!p) return node
  return suffix ? `${provinceName(p)}, ${coastName(map, node)}` : provinceName(p)
}

/** Назва держави з view.json: `look` може бути відсутній (невідома держава) */
export const powerName = (look: { name: string; nameEn?: string } | undefined, id: string): string =>
  look ? (current === 'en' && look.nameEn) || look.name : id

/** Підпис провінції на карті: англійська назва інакше за довжиною, тож шрифт і ширину тексту підганяємо під українську рамку */
export function fitLabel(p: { name: string; nameEn?: string }, fs: number, tl: number | undefined): { text: string; fs: number; tl: number | undefined } {
  const text = provinceName(p).toUpperCase()
  if (text.length === p.name.length || tl === undefined) return { text, fs, tl }
  const ratio = text.length / p.name.length
  return ratio > 1 ? { text, fs: Math.round((fs / ratio) * 10) / 10, tl } : { text, fs, tl: Math.round(tl * ratio) }
}

const ordinalEn = (n: number): string => {
  const mod100 = n % 100
  const suffix = mod100 >= 11 && mod100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th'
  return `${n}${suffix}`
}

/** Ім'я юніта для показу: типове українське ім'я в англійському режимі стає «1st Army», власні імена лишаються як є */
export function unitName(u: { name?: string; type: 'army' | 'fleet'; id: string }): string {
  if (!u.name) return `${t(u.type === 'army' ? 'unit.army' : 'unit.fleet')} ${u.id}`
  if (current !== 'en') return safe(u.name)
  const d = parseDefaultUnitName(u.name)
  return d ? `${ordinalEn(d.n)} ${t(d.type === 'army' ? 'unit.army' : 'unit.fleet')}` : safe(u.name)
}

/** Повідомлення рушія й хоста приходять українською: в англійському режимі підставляємо переклад, якщо він відомий */
export const tr = (text: string): string => (current === 'en' ? translateMessage(text) : text)
