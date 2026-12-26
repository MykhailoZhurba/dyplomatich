/** Екран «Створити із зображення»: чернетка, вибір картинки, обведення */
import { useEffect, useState } from 'react'
import type { MapBundle } from '../../../shared/mapCheck'
import type { TraceDoc } from '../../../shared/mapTrace/types'
import { t, useLang } from '../../i18n'
import { pixelsOf, type Picture } from './loadPicture'
import { loadDraft } from './traceDraft'
import { newTraceDoc } from './traceState'
import { TraceStart } from './TraceStart'
import { TraceWorkspace } from './TraceWorkspace'

export type Session = { doc: TraceDoc; picture: Picture; n: number }

interface Props {
  onBack: () => void
  onDone: (bundle: MapBundle) => void
}

export function TraceScreen({ onBack, onDone }: Props) {
  useLang()
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [choosing, setChoosing] = useState(false)

  useEffect(() => {
    let gone = false
    const restore = async () => {
      const draft = await loadDraft()
      if (!draft) return
      const pixels = await pixelsOf(draft.picture)
      // чужий розмір означає зіпсовану чернетку: ділянки не зійдуться з картинкою
      if (!gone && pixels.width === draft.doc.width && pixels.height === draft.doc.height) {
        setSession({ doc: draft.doc, picture: { blob: draft.picture, pixels }, n: 0 })
      }
    }
    void restore().catch(() => undefined).then(() => !gone && setLoading(false))
    return () => {
      gone = true
    }
  }, [])

  const start = (picture: Picture) => {
    setSession((s) => ({ doc: newTraceDoc(picture.pixels.width, picture.pixels.height), picture, n: (s?.n ?? 0) + 1 }))
    setChoosing(false)
  }
  if (loading) return <p className="trace-start" role="status">{t('trace.start.loading')}</p>
  if (!session || choosing) return <TraceStart onPicture={start} onBack={onBack} onKeep={session ? () => setChoosing(false) : undefined} />
  return (
    <TraceWorkspace key={session.n} doc={session.doc} picture={session.picture} onBack={onBack} onDone={onDone}
      onDocSaved={(doc) => setSession((s) => s && { ...s, doc })}
      onOther={() => window.confirm(t('trace.otherConfirm')) && setChoosing(true)} />
  )
}
