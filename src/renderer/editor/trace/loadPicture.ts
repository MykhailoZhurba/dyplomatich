/** Картинка з файлу чи чернетки: зменшена копія для показу й пікселі для пошуку меж */
import type { Pixels } from '../../../shared/mapTrace/types'
import { fileError, targetSize, type PictureError } from './pictureSize'

export interface Picture {
  blob: Blob
  pixels: Pixels
}

export type Loaded = { ok: true; picture: Picture } | { ok: false; error: PictureError }

function canvas(width: number, height: number): CanvasRenderingContext2D {
  const c = document.createElement('canvas')
  c.width = width
  c.height = height
  const ctx = c.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('canvas')
  return ctx
}

/** Пікселі готової (вже зведеної) картинки */
export async function pixelsOf(blob: Blob): Promise<Pixels> {
  const bitmap = await createImageBitmap(blob)
  const ctx = canvas(bitmap.width, bitmap.height)
  ctx.drawImage(bitmap, 0, 0)
  bitmap.close()
  return ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height)
}

export async function loadPicture(file: Blob): Promise<Loaded> {
  const bad = fileError(file.type, file.size)
  if (bad) return { ok: false, error: bad }
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
    const size = targetSize(bitmap.width, bitmap.height)
    if (typeof size === 'string') {
      bitmap.close()
      return { ok: false, error: size }
    }
    const ctx = canvas(size.width, size.height)
    ctx.fillStyle = '#fff' // прозоре стає білим
    ctx.fillRect(0, 0, size.width, size.height)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(bitmap, 0, 0, size.width, size.height)
    bitmap.close()
    const blob = await new Promise<Blob | null>((done) => ctx.canvas.toBlob(done, 'image/jpeg', 0.9))
    if (!blob) return { ok: false, error: 'broken' }
    // пікселі з тієї самої JPEG-копії, що й у чернетці: після перезавантаження межі ті самі
    return { ok: true, picture: { blob, pixels: await pixelsOf(blob) } }
  } catch {
    return { ok: false, error: 'broken' }
  }
}
