/** Які картинки приймаємо і в який розмір зводимо */
import { TRACE_SIZE } from '../../../shared/mapTrace/types'

export const MAX_FILE = 25 * 1024 * 1024
export const MIN_SIDE = 100
export const TYPES = ['image/png', 'image/jpeg', 'image/webp']

export type PictureError = 'type' | 'big' | 'small' | 'narrow' | 'broken'

export const fileError = (type: string, size: number): PictureError | null =>
  !TYPES.includes(type) ? 'type' : size > MAX_FILE ? 'big' : null

export function targetSize(width: number, height: number): { width: number; height: number } | PictureError {
  if (Math.min(width, height) < MIN_SIDE) return 'small'
  const k = TRACE_SIZE / Math.max(width, height)
  const out = { width: Math.round(width * k), height: Math.round(height * k) }
  return Math.min(out.width, out.height) < MIN_SIDE ? 'narrow' : out
}
