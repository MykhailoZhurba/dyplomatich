/** Картка без картинки: файл, перетягування або вставка */
import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ImageUp } from 'lucide-react'
import { t, useLang } from '../../i18n'
import { ICON } from '../../icon'
import { loadPicture, type Picture } from './loadPicture'
import type { PictureError } from './pictureSize'

interface Props {
  onPicture: (picture: Picture) => void
  onBack: () => void
  /** Є чернетка, і гравець передумав її міняти */
  onKeep?: (() => void) | undefined
}

export function TraceStart({ onPicture, onBack, onKeep }: Props) {
  useLang()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<PictureError | null>(null)
  const input = useRef<HTMLInputElement>(null)

  const open = async (file: Blob | null | undefined) => {
    if (!file) return
    setBusy(true)
    setError(null)
    const r = await loadPicture(file)
    setBusy(false)
    if (r.ok) onPicture(r.picture)
    else setError(r.error)
  }
  const openRef = useRef(open)
  openRef.current = open
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'))
      if (file) void openRef.current(file)
    }
    window.addEventListener('paste', paste)
    return () => window.removeEventListener('paste', paste)
  }, [])

  return (
    <div className="trace-start" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void open(e.dataTransfer.files[0]) }}>
      <section className="card">
        <h2>{t('trace.title')}</h2>
        <p>{t('trace.start.how')}</p>
        <button type="button" className="primary" disabled={busy} onClick={() => input.current?.click()}>
          <ImageUp {...ICON} /> {t('trace.start.file')}
        </button>
        <input ref={input} type="file" hidden accept="image/png,image/jpeg,image/webp" onChange={(e) => { void open(e.target.files?.[0]); e.target.value = '' }} />
        <p className="hint">{t('trace.start.drop')}</p>
        {busy && <p role="status">{t('trace.start.loading')}</p>}
        {error && <p className="error" role="alert">{t(`trace.err.${error}`)}</p>}
        <p className="hint">{t('trace.start.rights')}</p>
        <div className="row">
          <button type="button" className="ghost" onClick={onBack}><ArrowLeft {...ICON} /> {t('trace.back')}</button>
          {onKeep && <button type="button" className="ghost" onClick={onKeep}>{t('trace.keep')}</button>}
        </div>
      </section>
    </div>
  )
}
