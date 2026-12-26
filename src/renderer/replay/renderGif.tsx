import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { startWeekOf, stateAt, type GameMap, type GameState, type ReplayFrame } from '../../core'
import { powerName, t } from '../i18n'
import { weekRange } from '../i18n/calendar'
import { MapView } from '../MapView'
import type { MapView as View } from '../mapData'
import { frameDelay, gifWriter } from './encode'

/** Ширина GIF у пікселях: досить, щоб читалися підписи, і файл не завеликий */
const GIF_WIDTH = 960
/** Висота смуги таймлайну під картою */
const BAR = 64

export const frameLabel = (f: ReplayFrame, startWeek = 1): string => `${t('phase.turn', { turn: f.turn })} · ${t(`phase.${f.phase}`)} · ${weekRange(f.turn, startWeek)}`

/** Малює карту кадру в прихованому контейнері й віддає її як окремий SVG-документ */
function svgOf(root: ReturnType<typeof createRoot>, host: HTMLElement, props: Parameters<typeof MapView>[0]): string {
  flushSync(() => root.render(<MapView {...props} />))
  const svg = host.querySelector('svg')!.cloneNode(true) as SVGSVGElement
  svg.append(...host.querySelector('.units')!.cloneNode(true).childNodes) // юніти лежать в окремому шарі над картою
  svg.querySelectorAll('.focus-ring').forEach((n) => n.remove()) // кільце фокуса ховає CSS, якого в картинці немає
  svg.querySelectorAll('.frames').forEach((n) => n.removeAttribute('transform')) // у картинці юніти стоять рівно
  svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  svg.setAttribute('width', String(props.view.width))
  svg.setAttribute('height', String(props.view.height))
  return new XMLSerializer().serializeToString(svg)
}

function loadImage(svg: string): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error(t('replay.gifError')))
    img.src = url
  }).finally(() => URL.revokeObjectURL(url)) as Promise<HTMLImageElement>
}

/** Таймлайн під картою: підпис фази, смуга прогресу з позначками ходів, переможці на останньому кадрі */
function drawTimeline(ctx: CanvasRenderingContext2D, top: number, w: number, frames: readonly ReplayFrame[], i: number, map: GameMap, view: View, startWeek: number): void {
  const f = frames[i]!
  ctx.fillStyle = '#241c13'
  ctx.fillRect(0, top, w, BAR)
  ctx.fillStyle = '#eadfc6'
  ctx.font = '20px Forum, Georgia, serif'
  ctx.textBaseline = 'middle'
  const winners = f.winners.map((p) => powerName(view.powers[p], p)).join(', ')
  ctx.fillText(winners ? `${frameLabel(f, startWeek)} · ${t('game.winners')} ${winners}` : frameLabel(f, startWeek), 16, top + 20)
  // Праворуч: скільки ЦС у кожної держави, кружечком її кольору
  const scs = Object.values(map.provinces).filter((p) => p.supplyCenter)
  let x = w - 16
  ctx.textAlign = 'right'
  for (const p of [...map.powers].reverse()) {
    const n = scs.filter((sc) => f.owners[sc.id] === p).length
    if (!n) continue
    ctx.fillStyle = '#eadfc6'
    ctx.fillText(String(n), x, top + 20)
    x -= ctx.measureText(String(n)).width + 12
    ctx.fillStyle = view.powers[p]?.color ?? '#888'
    ctx.beginPath()
    ctx.arc(x + 4, top + 20, 7, 0, Math.PI * 2)
    ctx.fill()
    x -= 20
  }
  ctx.textAlign = 'left'
  const x0 = 16
  const span = w - 32
  const y = top + 46
  const at = (k: number) => x0 + (frames.length > 1 ? (span * k) / (frames.length - 1) : span)
  ctx.fillStyle = '#3b2f20'
  ctx.fillRect(x0, y - 3, span, 6)
  ctx.fillStyle = '#c9a45c'
  ctx.fillRect(x0, y - 3, at(i) - x0, 6)
  frames.forEach((g, k) => {
    if (g.phase !== 'move') return
    ctx.fillStyle = k <= i ? '#c9a45c' : '#6d5830'
    ctx.fillRect(at(k) - 1, y - 8, 2, 16)
  })
  ctx.beginPath()
  ctx.arc(at(i), y, 7, 0, Math.PI * 2)
  ctx.fill()
}

export interface GifInput {
  map: GameMap
  view: View
  base: GameState
  frames: readonly ReplayFrame[]
  /** Скільки показувати один кадр, мс */
  delay: number
  onProgress?: (done: number, total: number) => void
}

/** Робить GIF з усього запису партії: карта кожної фази й таймлайн під нею */
export async function renderReplayGif({ map, view, base, frames, delay, onProgress }: GifInput): Promise<Blob> {
  const host = document.createElement('div')
  host.style.cssText = 'position:fixed;left:-10000px;top:0;width:800px;height:600px;overflow:hidden'
  document.body.appendChild(host)
  const root = createRoot(host)
  try {
    const w = GIF_WIDTH
    const mapH = Math.round((view.height / view.width) * w)
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = mapH + BAR
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    const out = gifWriter()
    for (let i = 0; i < frames.length; i++) {
      const img = await loadImage(svgOf(root, host, { map, view, state: stateAt(base, frames[i]!) }))
      ctx.drawImage(img, 0, 0, w, mapH)
      drawTimeline(ctx, mapH, w, frames, i, map, view, startWeekOf(base))
      out.add({ rgba: ctx.getImageData(0, 0, w, mapH + BAR).data, width: w, height: mapH + BAR, delay: frameDelay(delay, i, frames.length) })
      onProgress?.(i + 1, frames.length)
      await new Promise((r) => setTimeout(r)) // не блокуємо вікно надовго
    }
    const bytes = out.finish()
    return new Blob([bytes as BlobPart], { type: 'image/gif' })
  } finally {
    root.unmount()
    host.remove()
  }
}

/** Віддає файл користувачу: у застосунку з’являється вікно «Зберегти як», у браузері звичайне завантаження */
export function saveBlob(name: string, blob: Blob): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
