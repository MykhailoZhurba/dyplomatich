import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import europe from '../../maps/europe/map.json'
import { photosUk } from '../renderer/i18n/photos.uk'
import { isPhoto, PRESS_PHOTOS } from './pressPhotos'

const ids = Object.keys(PRESS_PHOTOS).sort()

describe('архівні фото для газет', () => {
  it('кожне фото має файл, підпис і рядок у переліку джерел, а зайвих немає', () => {
    const files = readdirSync('src/renderer/assets/press').map((f) => f.replace(/\.webp$/, ''))
    const sources = [...readFileSync('docs/press-photos.md', 'utf8').matchAll(/^\| `([a-z-]+)` \|.*hdl\.loc\.gov\/loc\.pnp\/ggbain\.\d{5}\) \|$/gm)].map((m) => m[1])
    expect(files.sort()).toEqual(ids)
    expect(Object.keys(photosUk).map((k) => k.replace('photo.', '')).sort()).toEqual(ids)
    expect(sources.sort()).toEqual(ids)
  })

  it('держави справжні, і в кожної є свої фото', () => {
    const used = new Set(Object.values(PRESS_PHOTOS).filter((p) => p !== null))
    expect([...used].sort()).toEqual([...europe.powers].sort())
  })

  it('приймає лише id з добірки', () => {
    expect(isPhoto('trench')).toBe(true)
    for (const bad of ['', 'toString', '__proto__', '../trench', null, 1, undefined]) expect(isPhoto(bad)).toBe(false)
  })
})
