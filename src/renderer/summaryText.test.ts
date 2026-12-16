import { afterEach, describe, expect, it } from 'vitest'
import { buildMap, type MapDef, type SummaryEvent, SUMMARY_KIND_ORDER } from '../core'
import europeDef from '../../maps/europe/map.json'
import { MAPS } from '../shared/maps'
import { setLang } from './i18n'
import { en } from './i18n/en'
import { uk } from './i18n/uk'
import { describeEvent } from './summaryText'

const map = buildMap(europeDef as MapDef)
const view = MAPS['europe']!.view
const [p1, p2] = map.powers as [string, string]
const unit = { id: 'u1', type: 'army' as const, name: 'Перша армія' }
const base = { phase: 'move' as const, provinces: [] }

afterEach(() => setLang('uk'))

describe('текст підсумку ходу', () => {
  const samples: SummaryEvent[] = [
    { ...base, kind: 'victory', winners: [p1, p2] },
    { ...base, kind: 'eliminated', power: p1 },
    { ...base, kind: 'allianceBroken', power: p1, other: p2 },
    { ...base, kind: 'dislodged', power: p1, other: p2, unit, from: 'paris', attackFrom: 'burgundy' },
    { ...base, kind: 'dislodged', power: p1, other: null, unit, from: 'paris', attackFrom: 'burgundy' },
    ...(['cut', 'invalid', 'bounced', 'convoy', 'blocked'] as const).map((reason): SummaryEvent => ({ ...base, kind: 'failed', power: p1, unit, from: 'paris', to: 'burgundy', reason, order: 'move' })),
    { ...base, kind: 'destroyed', power: p1, unit, from: 'paris' },
    { ...base, kind: 'captured', power: p1, other: null, provinces: ['paris'] },
    { ...base, kind: 'painted', power: p1, other: p2, provinces: ['burgundy'] },
    { ...base, kind: 'built', power: p1, unit, to: 'paris' },
    { ...base, kind: 'disbanded', power: p1, unit, from: 'paris' },
    { ...base, kind: 'retreat', power: p1, unit, from: 'paris', to: 'burgundy' },
    { ...base, kind: 'move', power: p1, unit, from: 'paris', to: 'burgundy' }
  ]

  it('кожен рядок повністю заповнений, без незамінених {полів}', () => {
    for (const lang of ['uk', 'en'] as const) {
      setLang(lang)
      for (const e of samples) expect(describeEvent(map, view, e), `${lang} ${e.kind}`).not.toMatch(/\{\w+\}|undefined/)
    }
  })

  it('має ключі для кожного виду події в обох мовах', () => {
    for (const k of SUMMARY_KIND_ORDER) {
      expect(uk).toHaveProperty(`summary.group.${k}`)
      expect(en).toHaveProperty(`summary.group.${k}`)
    }
  })

  it('мув описує звідки й куди, нейтральний власник читається словом', () => {
    setLang('en')
    expect(describeEvent(map, view, samples[samples.length - 1]!)).toMatch(/1st Army.*Île-de-France.*Burgundy/)
    expect(describeEvent(map, view, samples.find((e) => e.kind === 'captured')!)).toContain('neutral')
  })
})
