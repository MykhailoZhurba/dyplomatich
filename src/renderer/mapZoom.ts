export interface Box { x: number; y: number; w: number; h: number }

export const MAX_ZOOM = 6
/** Скільки пікселів курсор може зсунутись, перш ніж клік стає перетягуванням */
export const DRAG_THRESHOLD = 4

/** Тримає вікно в межах повної карти (не можна витягти карту геть з екрана) */
export function clampBox(box: Box, full: Box): Box {
  return {
    ...box,
    x: Math.min(Math.max(box.x, full.x), full.x + full.w - box.w),
    y: Math.min(Math.max(box.y, full.y), full.y + full.h - box.h)
  }
}

/** Масштабує вікно в `factor` разів (>1 наближає) навколо точки `at` у координатах карти; точка лишається під курсором */
export function zoomAt(box: Box, full: Box, at: [number, number], factor: number): Box {
  const w = Math.min(full.w, Math.max(full.w / MAX_ZOOM, box.w / factor))
  const k = w / box.w
  return clampBox({ x: at[0] - (at[0] - box.x) * k, y: at[1] - (at[1] - box.y) * k, w, h: box.h * k }, full)
}

/** Зсуває вікно на (dx, dy) одиниць карти */
export function panBox(box: Box, full: Box, dx: number, dy: number): Box {
  return clampBox({ ...box, x: box.x + dx, y: box.y + dy }, full)
}

/** Скільки разів вікно має бути менше за всю карту, щоб підсвічена провінція читалася (підсумок ходу) */
export const FOCUS_ZOOM = 2.5

/** Центрує вікно на точці `at`; якщо воно ширше за `full.w / minZoom`, наближає до цього розміру, а вже ближче вікно не віддаляє */
export function centerOn(box: Box, full: Box, at: [number, number], minZoom = FOCUS_ZOOM): Box {
  const w = Math.min(box.w, full.w / minZoom)
  const h = box.h * (w / box.w)
  return clampBox({ x: at[0] - w / 2, y: at[1] - h / 2, w, h }, full)
}

/** Відступ від крайніх точок до краю вікна, частка ширини карти */
const FIT_PAD = 1 / 14

/**
 * Вікно, в якому видно всі точки (провінції події): не ближче за `minZoom`, у центрі їх середина.
 * `shift`: частка ширини вікна, на яку цілі зсуваються праворуч від центру (ліворуч лежить панель підсумку), `down`: частка висоти, на яку вниз.
 */
export function fitPoints(box: Box, full: Box, points: [number, number][], shift = 0, minZoom = FOCUS_ZOOM, down = 0): Box {
  if (points.length === 0) return box
  const xs = points.map((p) => p[0])
  const ys = points.map((p) => p[1])
  const pad = full.w * FIT_PAD
  const aspect = box.h / box.w
  const need = Math.max(Math.max(...xs) - Math.min(...xs) + 2 * pad, (Math.max(...ys) - Math.min(...ys) + 2 * pad) / aspect)
  const w = Math.min(full.w, Math.max(Math.min(box.w, full.w / minZoom), need))
  const h = w * aspect
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2 - w * shift
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2 - h * down
  return clampBox({ x: cx - w / 2, y: cy - h / 2, w, h }, full)
}

/** Прямокутник поверх карти в частках видимого вікна: 0 це лівий чи верхній край, 1 правий чи нижній */
export interface Cover { left: number; top: number; right: number; bottom: number }

/**
 * Центрує вікно на точці так, щоб її не затулило вікно чату: спершу звичайний центр, далі праворуч від чату, далі під ним.
 * Біля краю карти зсув обрізається, тож перевіряємо, де точка справді опинилась.
 */
export function fitClear(box: Box, full: Box, at: [number, number], cover: Cover | null): Box {
  const middle = fitPoints(box, full, [at])
  if (!cover) return middle
  const hidden = (b: Box) => {
    const x = (at[0] - b.x) / b.w
    const y = (at[1] - b.y) / b.h
    return x > cover.left && x < cover.right && y > cover.top && y < cover.bottom
  }
  const beside = fitPoints(box, full, [at], (cover.right + 1) / 2 - 0.5)
  const below = fitPoints(box, full, [at], 0, FOCUS_ZOOM, (cover.bottom + 1) / 2 - 0.5)
  return [middle, beside, below].find((b) => !hidden(b)) ?? middle
}
