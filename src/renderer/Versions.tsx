import { useCallback, useEffect, useRef, useState } from 'react'
import type { AppVersionInfo, Result, VersionInfo, VersionsList } from '../shared/versions'
import { t, tr, useLang } from './i18n'
import { useDownloadProgress } from './useVersions'
import { VersionRow } from './VersionRow'
import { markDownloaded, readShowPrerelease, visibleVersions, without, writeShowPrerelease } from './versionsView'
import './versions.css'

type Busy = 'download' | 'launch' | 'remove'

interface Props {
  info: AppVersionInfo
  /** Версія, до якої прокрутити й показати опис (перехід з банера) */
  focus?: string
  onBack: () => void
}

/** Екран «Версії»: усі релізи з GitHub, завантаження, запуск і видалення */
export function Versions({ info, focus, onBack }: Props) {
  useLang()
  const api = window.versions!
  const [list, setList] = useState<VersionsList | null>(null)
  const [checking, setChecking] = useState(false)
  const [showPre, setShowPre] = useState(readShowPrerelease)
  const [busy, setBusy] = useState<Record<string, Busy>>({})
  const [error, setError] = useState<string | null>(null)
  const { progress, clear } = useDownloadProgress()
  const cancelled = useRef(new Set<string>())

  const load = useCallback(async (force: boolean) => {
    setChecking(true)
    try {
      setList(await api.list(force))
    } catch (e) {
      setList({ ok: false, error: e instanceof Error ? e.message : String(e) })
    }
    setChecking(false)
  }, [api])
  useEffect(() => { void load(false) }, [load])

  const patch = (fn: (v: VersionInfo[]) => VersionInfo[]) => setList((l) => (l?.ok ? { ...l, versions: fn(l.versions) } : l))

  const run = async (version: string, kind: Busy, action: () => Promise<Result>, onOk?: () => void) => {
    setError(null)
    setBusy((b) => ({ ...b, [version]: kind }))
    let r: Result
    try {
      r = await action()
    } catch (e) {
      r = { ok: false, error: e instanceof Error ? e.message : String(e) }
    }
    setBusy((b) => without(b, version))
    clear(version)
    if (r.ok) onOk?.()
    else if (!cancelled.current.delete(version)) setError(t('versions.actionError', { error: tr(r.error) }))
  }

  const download = (v: string) => run(v, 'download', () => api.download(v), () => patch((vs) => markDownloaded(vs, v, true)))
  const remove = (v: string) => run(v, 'remove', () => api.remove(v), () => patch((vs) => markDownloaded(vs, v, false)))
  const launch = (v: string) => {
    if (window.confirm(t('versions.launchConfirm', { version: v }))) void run(v, 'launch', () => api.launch(v))
  }
  const cancel = (v: string) => { cancelled.current.add(v); api.cancel(v) }
  const togglePre = (on: boolean) => { setShowPre(on); writeShowPrerelease(on) }

  const rows = list?.ok ? visibleVersions(list.versions, showPre) : []
  return (
    <div className="guide-scroll">
      <article className="guide card versions">
        <h1>{t('versions.title')}</h1>
        <p className="lead">{t('versions.lead', { version: info.current })}</p>
        <div className="versions-bar">
          <label className="check">
            <input type="checkbox" checked={showPre} onChange={(e) => togglePre(e.target.checked)} />
            {t('versions.prerelease')}
          </label>
          <button className="small" disabled={checking} onClick={() => void load(true)}>{checking ? t('versions.checking') : t('versions.check')}</button>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        {list && !list.ok && <p className="error" role="alert">{t('versions.listError', { error: tr(list.error) })}</p>}
        {list?.ok && list.offline && <p className="hint">{t('versions.offline')}</p>}
        {!list && <p className="hint">{t('versions.loading')}</p>}
        {list?.ok && rows.length === 0 && <p className="hint">{t('versions.empty')}</p>}
        <ul className="version-list">
          {rows.map((v) => (
            <VersionRow
              key={v.version}
              info={v}
              busy={busy[v.version] ?? null}
              progress={progress[v.version]}
              focused={focus === v.version}
              onDownload={() => void download(v.version)}
              onCancel={() => cancel(v.version)}
              onLaunch={() => launch(v.version)}
              onRemove={() => void remove(v.version)}
            />
          ))}
        </ul>
        <p className="hint">{t('versions.hint.shared')}</p>
        <p className="hint">{t('versions.hint.net')}</p>
        <button className="ghost" onClick={onBack}>{t('common.back')}</button>
      </article>
    </div>
  )
}
