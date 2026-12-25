import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Контраст кольорів теми за WCAG 2.1: звичайний текст ≥ 4.5:1, межі й фокус ≥ 3:1
const css = readFileSync(new URL('./styles.css', import.meta.url), 'utf8')
const block = (selector: RegExp) => {
  const body = css.match(selector)?.[1]
  if (!body) throw new Error(`немає блоку ${selector}`)
  return Object.fromEntries([...body.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1]!, m[2]!]))
}
const desk = block(/:root \{([^}]*)\}/)
const paper = { ...desk, ...block(/\.card, \.sidebar[^{]*\{([^}]*)\}/) }

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}
const ratio = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi! + 0.05) / (lo! + 0.05)
}

for (const [material, vars] of [['стіл', desk], ['папір', paper]] as const) {
  const v = (name: string) => {
    const c = vars[name]
    if (!c) throw new Error(`немає змінної --${name}`)
    return c
  }
  describe(`контраст: ${material}`, () => {
    for (const bg of ['panel', 'panel-2', 'panel-3'])
      for (const fg of ['text', 'muted', 'head', 'danger', 'ok'])
        it(`${fg} на ${bg} ≥ 4.5`, () => expect(ratio(v(fg), v(bg))).toBeGreaterThanOrEqual(4.5))
    it('текст вибраної й головної кнопки ≥ 4.5', () => {
      expect(ratio(v('pick-ink'), v('pick'))).toBeGreaterThanOrEqual(4.5)
      for (const wax of ['wax', 'wax-2']) expect(ratio(v('wax-ink'), v(wax))).toBeGreaterThanOrEqual(4.5)
    })
    it('рамка фокусу помітна на фоні ≥ 3', () => {
      for (const bg of ['panel', 'panel-2']) expect(ratio(v('focus'), v(bg))).toBeGreaterThanOrEqual(3)
    })
  })
}
