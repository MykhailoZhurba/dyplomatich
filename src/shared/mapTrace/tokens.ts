/** Фішки поверх меж: під фішкою межі не видно, тож сусідні провінції самі продовжують її крізь фішку */
import { disc, type Circle } from './circles'
import { otherFill, type Clutter } from './clutter'
import { spread } from './imageOps'

/** Наскільки нутрощі фішки менші за її коло: сам обідок і так межа */
const RIM = 2
/** Менше коло це кружечок ТЦК: він стоїть усередині провінції, а не поверх межі */
const TOKEN_R = 28
/** На такій відстані від фішки видно, між якими заливками вона стоїть */
const AROUND = 6
/** Найширша межа між двома заливками разом із розмитими краями */
const BORDER = 14
/** Ближче до штриха видно його розмитий край, а не заливку */
const BLUR = 2

/**
 * Стінки від фішки до меж, що впираються в неї. Обідок зникає разом із тонкими кінцями цих меж, і через кільце, яке
 * лишилось, дві країни злилися б в одну провінцію. Обходимо фішку навколо: де заливка міняється, там і межа.
 */
function spokes(c: Circle, channels: Float32Array[], unknown: Uint8Array, w: number): number[] {
  const h = unknown.length / w
  const R = c.r + AROUND
  const at = (step: number, r: number): number => {
    const x = Math.round(c.x + r * Math.cos(step / R))
    const y = Math.round(c.y + r * Math.sin(step / R))
    return x < 0 || y < 0 || x >= w || y >= h ? -1 : y * w + x
  }
  const out: number[] = []
  let fill = -1
  let last = 0
  for (let step = 0; step < 2 * Math.PI * R + BORDER; step++) {
    const i = at(step, R)
    if (i < 0 || unknown[i]) continue
    if (fill >= 0 && step - last <= BORDER && otherFill(channels, fill, i)) {
      for (let r = c.r - RIM - 1; r <= R + RIM; r += 0.5) out.push(at((last + step) / 2, r))
    }
    fill = i
    last = step
  }
  return out.filter((i) => i >= 0)
}

/** Домальовує в `wall` (на місці) фішки, під якими проходить межа */
export function bridgeTokens(wall: Uint8Array, circles: Circle[], strokes: Uint8Array, { rest, covered }: Clutter, channels: Float32Array[], w: number): void {
  const h = wall.length / w
  const unknown = spread(strokes, w, BLUR).map((v, i) => v | covered[i]!)
  for (const c of circles) {
    const links = c.r < TOKEN_R ? [] : spokes(c, channels, unknown, w)
    if (!links.length && !disc(c, RIM, w, h).some((i) => rest[i])) continue
    for (const i of links) wall[i] = 1
    for (const i of disc(c, -RIM, w, h)) wall[i] = 1
  }
}
