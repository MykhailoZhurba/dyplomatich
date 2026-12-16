import { useEffect, useState } from 'react'
import type { InstallKind, VersionInfo } from '../shared/versions'
import { DownloadBar } from './DownloadBar'
import { t, tr } from './i18n'
import { useDownloadProgress } from './useVersions'
import { pendingUpdate, percent, readDismissed, writeDismissed } from './versionsView'
import './versions.css'

type Stage = { s: 'idle' } | { s: 'busy' } | { s: 'done' } | { s: 'error'; error: string }

interface Props {
  current: string
  kind: InstallKind
  /** Відкрити екран «Версії» на цьому релізі */
  onNews: (version: string) => void
}

/** Банер у головному меню: є новіша стабільна версія. Перевірка одна, при появі меню; без мережі мовчить */
export function UpdateBanner({ current, kind, onNews }: Props) {
  const [update, setUpdate] = useState<VersionInfo | null>(null)
  const [stage, setStage] = useState<Stage>({ s: 'idle' })
  const { progress } = useDownloadProgress()

  useEffect(() => {
    let alive = true
    window.versions?.list(false).then((r) => {
      if (alive && r.ok) setUpdate(pendingUpdate(r.versions, current, readDismissed()) ?? null)
    }, () => undefined)
    return () => { alive = false }
  }, [current])

  if (!update) return null
  const { version } = update
  const busy = stage.s === 'busy'
  const pct = percent(progress[version])

  const install = async () => {
    setStage({ s: 'busy' })
    try {
      const r = await window.versions!.update(version)
      setStage(r.ok ? { s: 'done' } : { s: 'error', error: r.error })
    } catch (e) {
      setStage({ s: 'error', error: e instanceof Error ? e.message : String(e) })
    }
  }
  const launch = async () => {
    const r = await window.versions!.launch(version)
    if (!r.ok) setStage({ s: 'error', error: r.error })
  }
  const later = () => { writeDismissed(version); setUpdate(null) }

  return (
    <div className="update-banner" role="status">
      <strong>{t('update.banner', { version })}</strong>
      {busy && (
        <div className="update-progress">
          <DownloadBar label={t('versions.progress', { version })} value={pct} />
          <span className="muted">{pct >= 100 ? t('update.installing') : t('update.downloading', { percent: pct })}</span>
        </div>
      )}
      {stage.s === 'done' && <p className="update-msg">{doneText(kind, version)}</p>}
      {stage.s === 'error' && <p className="update-msg error">{t('update.error', { error: tr(stage.error) })}</p>}
      {kind === 'dev' && <p className="update-msg">{t('update.dev')}</p>}
      <div className="update-actions">
        {kind !== 'dev' && stage.s !== 'done' && <button className="primary" disabled={busy} onClick={install}>{t('update.install')}</button>}
        {stage.s === 'done' && kind === 'portable' && <button className="primary" onClick={launch}>{t('update.launch')}</button>}
        <button disabled={busy} onClick={() => onNews(version)}>{t('update.news')}</button>
        <button className="ghost" disabled={busy} onClick={later}>{t('update.later')}</button>
      </div>
    </div>
  )
}

function doneText(kind: InstallKind, version: string): string {
  if (kind === 'mac') return t('update.macDone')
  if (kind === 'portable') return t('update.portableDone', { version })
  return t('update.installing')
}
