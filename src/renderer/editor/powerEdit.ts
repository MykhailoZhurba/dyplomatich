import { MAP_LIMITS } from '../../shared/mapCheck'
import { t } from '../i18n'
import type { EditorDoc, EditResult } from './mapEdit'

export interface PowerLook { name: string; nameEn?: string; color: string }
export type PowerPatch = Partial<PowerLook>

const COLOR = /^#[0-9a-f]{6}$/i
/** Розрізнювані кольори для нових держав: беремо перший, якого ще немає на карті */
const PALETTE = ['#c0392b', '#2e86c1', '#27ae60', '#d4ac0d', '#8e44ad', '#e67e22', '#16a085', '#7f8c8d', '#d81b60', '#5d4037', '#00838f', '#827717']

/** Вільний id виду P1, P2…: унікальний серед держав карти й вигляду */
export function freePowerId(doc: EditorDoc): string {
  const taken = new Set([...doc.map.powers, ...Object.keys(doc.view.powers)])
  let n = 1
  while (taken.has(`P${n}`)) n++
  return `P${n}`
}

/** Колір для нової держави, ще не використаний іншою */
export function freePowerColor(doc: EditorDoc): string {
  return freeColor(Object.values(doc.view.powers).map((p) => p.color))
}

/** Перший колір палітри, якого немає серед зайнятих */
export function freeColor(taken: string[]): string {
  const used = new Set(taken.map((c) => c.toLowerCase()))
  const fromPalette = PALETTE.find((c) => !used.has(c))
  if (fromPalette) return fromPalette
  return hslHex((used.size * 47) % 360, 0.6, 0.45)
}

function hslHex(h: number, s: number, l: number): string {
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => {
    const k = (n + h / 30) % 12
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0')
  }
  return `#${f(0)}${f(8)}${f(4)}`
}

const tooLong = (s: string) => [...s].length > MAP_LIMITS.nameLength

/** Додає державу без рідних ТЦК і юнітів: їх задають у «Властивостях» */
export function addPower(doc: EditorDoc, look: PowerLook): EditResult {
  const name = look.name.trim()
  const nameEn = look.nameEn?.trim() ?? ''
  if (!name) return { ok: false, error: t('ed.err.pwName') }
  if (tooLong(name) || tooLong(nameEn)) return { ok: false, error: t('ed.err.pwNameLong', { max: MAP_LIMITS.nameLength }) }
  if (!COLOR.test(look.color)) return { ok: false, error: t('ed.err.pwColor') }
  if (doc.map.powers.length >= MAP_LIMITS.powersMax) return { ok: false, error: t('ed.err.pwMax', { max: MAP_LIMITS.powersMax }) }
  const id = freePowerId(doc)
  return {
    ok: true,
    doc: {
      map: { ...doc.map, powers: [...doc.map.powers, id] },
      view: { ...doc.view, powers: { ...doc.view.powers, [id]: { name, ...(nameEn ? { nameEn } : {}), color: look.color.toLowerCase() } } }
    }
  }
}

/** Змінює назву, англійську назву чи колір. Некоректний колір ігнорується; порожню назву перевіряє validateDoc. */
export function setPower(doc: EditorDoc, id: string, patch: PowerPatch): EditorDoc {
  const old = doc.view.powers[id]
  if (!old) return doc
  const next: PowerLook = { ...old, ...patch }
  if (patch.color !== undefined && !COLOR.test(patch.color)) next.color = old.color
  if (!next.nameEn) delete next.nameEn
  return { ...doc, view: { ...doc.view, powers: { ...doc.view.powers, [id]: next } } }
}

/** Видаляє державу: її провінції стають нейтральними (ТЦК лишаються), стартові юніти зникають */
export function removePower(doc: EditorDoc, id: string): EditResult {
  if (!doc.map.powers.includes(id)) return { ok: false, error: t('ed.err.pwUnknown') }
  if (doc.map.powers.length <= MAP_LIMITS.powersMin) return { ok: false, error: t('ed.err.pwMin', { min: MAP_LIMITS.powersMin }) }
  const { [id]: _gone, ...powers } = doc.view.powers
  void _gone
  const provinces = doc.map.provinces.map((p) => {
    if (p.initialOwner !== id) return p
    const { initialOwner: _o, ...rest } = p
    void _o
    return rest
  })
  return {
    ok: true,
    doc: {
      map: { ...doc.map, powers: doc.map.powers.filter((p) => p !== id), provinces, startUnits: doc.map.startUnits.filter((u) => u.owner !== id) },
      view: { ...doc.view, powers }
    }
  }
}

/** Скільки рідних ТЦК і стартових юнітів має держава */
export function powerStats(doc: EditorDoc, id: string): { centers: number; units: number } {
  return {
    centers: doc.map.provinces.filter((p) => p.supplyCenter && p.initialOwner === id).length,
    units: doc.map.startUnits.filter((u) => u.owner === id).length
  }
}
