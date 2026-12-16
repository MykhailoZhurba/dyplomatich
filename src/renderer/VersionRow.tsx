import { useEffect, useRef, useState } from 'react'
import type { DownloadProgress, VersionInfo } from '../shared/versions'
import { DownloadBar } from './DownloadBar'
import { getLang, t } from './i18n'
import { formatDate, percent, sizeMb } from './versionsView'

interface Props {
  info: VersionInfo
  /** Що зараз робиться з цією версією: завантаження, запуск чи видалення */
  busy: 'download' | 'launch' | 'remove' | null
  progress: DownloadProgress | undefined
  /** Показати опис одразу й прокрутити до рядка (перехід з банера) */
  focused: boolean
  onDownload: () => void
  onCancel: () => void
  onLaunch: () => void
  onRemove: () => void
}

/** Рядок списку версій: назва, мітки, опис змін і дії */
export function VersionRow({ info, busy, progress, focused, onDownload, onCancel, onLaunch, onRemove }: Props) {
  const [open, setOpen] = useState(focused)
  const ref = useRef<HTMLLIElement>(null)
  useEffect(() => { if (focused) ref.current?.scrollIntoView({ block: 'center' }) }, [focused])
  const date = formatDate(info.date, getLang())
  const pct = percent(progress)
  const idle = busy === null

  return (
    <li ref={ref} className={`version-row${info.current ? ' current' : ''}${focused ? ' focused' : ''}`}>
      <div className="version-head">
        <span className="version-name">{info.version}</span>
        {info.current && <span className="tag tag-current">{t('versions.tag.current')}</span>}
        {info.prerelease && <span className="tag tag-pre">{t('versions.tag.prerelease')}</span>}
        {info.downloaded && !info.current && <span className="tag tag-dl">{t('versions.tag.downloaded')}</span>}
        <span className="version-date muted">{date}</span>
      </div>
      <div className="version-actions">
        {!info.current && !info.downloaded && info.available && busy !== 'download' && (
          <button className="small" disabled={!idle} onClick={onDownload}>
            {t('versions.download', { size: t('versions.size', { n: sizeMb(info.size ?? 0) }) })}
          </button>
        )}
        {busy === 'download' && <button className="small" onClick={onCancel}>{t('versions.cancel')}</button>}
        {!info.current && info.downloaded && (
          <>
            <button className="small primary-inline" disabled={!idle} onClick={onLaunch}>{t('versions.launch')}</button>
            <button className="small ghost danger" disabled={!idle} onClick={onRemove}>{t('versions.remove')}</button>
          </>
        )}
        <button className="small ghost" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? t('versions.notes.hide') : t('versions.notes.show')}
        </button>
      </div>
      {busy === 'download' && (
        <div className="version-progress">
          <DownloadBar label={t('versions.progress', { version: info.version })} value={pct} />
          <span className="muted">{pct}%</span>
        </div>
      )}
      {!info.current && !info.downloaded && !info.available && <p className="version-note muted">{t('versions.unavailable')}</p>}
      {open && <pre className="version-notes">{info.notes.trim() || t('versions.notes.empty')}</pre>}
    </li>
  )
}
