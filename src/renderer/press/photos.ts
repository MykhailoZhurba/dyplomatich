import { PRESS_PHOTOS, type PhotoId } from '../../shared/pressPhotos'
import type { PowerId } from '../../core'

const FILES = import.meta.glob<string>('../assets/press/*.webp', { eager: true, query: '?url', import: 'default' })

/** Адреса файлу фото; undefined для невідомого id (газета з новішої версії) */
export const photoUrl = (id: string): string | undefined => FILES[`../assets/press/${id}.webp`]

function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[out[i], out[j]] = [out[j]!, out[i]!]
  }
  return out
}

/** Усі фото у випадковому порядку; фото своєї держави йдуть через одне, поки не скінчаться */
export function photoOrder(power: PowerId, random: () => number = Math.random): PhotoId[] {
  const all = shuffle(Object.keys(PRESS_PHOTOS) as PhotoId[], random)
  const own = all.filter((id) => PRESS_PHOTOS[id] === power)
  const rest = all.filter((id) => PRESS_PHOTOS[id] !== power)
  return Array.from({ length: Math.max(own.length, rest.length) }, (_, i) => [own[i], rest[i]]).flat().filter((id) => id !== undefined)
}
