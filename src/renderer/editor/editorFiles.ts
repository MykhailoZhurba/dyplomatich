import type { Result } from '../../shared/api'
import { MAP_LIMITS } from '../../shared/mapCheck'
import { issueText } from '../mapIssues'
import { formatBundle, parseBundle } from './docIO'
import type { EditorDoc } from './mapEdit'

/** Завантаження тексту як файлу (запасний шлях без Electron і «Експорт для репозиторію») */
export function downloadText(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

const fileNameOf = (doc: EditorDoc) => `${doc.map.id.replace(/[^\w-]/g, '_').slice(0, 40)}-edited.json`

export async function saveBundle(doc: EditorDoc): Promise<Result<{ saved: boolean }>> {
  const text = formatBundle(doc)
  if (window.mapFiles) return window.mapFiles.save({ text, name: fileNameOf(doc) })
  downloadText(fileNameOf(doc), text)
  return { ok: true, saved: true }
}

/** У браузері читає файл із прихованого <input type=file> (виклик має йти з кліку користувача) */
function pickBrowserFile(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.json,application/json'
    input.onchange = () => resolve(input.files?.[0] ?? null)
    input.oncancel = () => resolve(null)
    input.click()
  })
}

export async function openBundle(): Promise<Result<{ doc?: EditorDoc }>> {
  let text: string | undefined
  if (window.mapFiles) {
    const r = await window.mapFiles.open()
    if (!r.ok) return r
    text = r.text
  } else {
    const file = await pickBrowserFile()
    if (file && file.size > MAP_LIMITS.jsonLength) return { ok: false, error: issueText({ code: 'tooBig' }) }
    text = await file?.text()
  }
  if (text === undefined) return { ok: true }
  const parsed = parseBundle(text)
  return parsed.ok ? { ok: true, doc: parsed.doc } : { ok: false, error: parsed.error }
}
