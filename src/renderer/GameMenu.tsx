import { useState } from 'react'
import { Guide } from './Guide'
import { REPORT_DESCRIPTION_MAX } from './bugReport'
import { t, tr, useLang } from './i18n'
import type { Result } from '../shared/api'
import { createPortal } from 'react-dom'
import { Menu } from 'lucide-react'
import { ICON } from './icon'
import { SettingsPanel } from './SettingsScreen'

interface Props {
  /** Поточний нікнейм; без нього пункт зміни нікнейма не показується (локальна гра) */
  nickname?: string
  onRename?: (name: string) => void
  leaveConfirm?: string
  onLeave: () => void
  /** Зберегти звіт про помилку; без нього пункту немає. `host` дає іншу примітку про приватність */
  onReport?: (description: string) => Promise<Result<{ saved: boolean }>>
  reportHost?: boolean
  /**
   * Нічия за згодою. `voted`: ваш голос уже віддано (тоді кнопка його відкликає); `local`: гра на одному ПК, кнопка одразу завершує гру.
   * Без цього пункту немає (глядач, гру завершено).
   */
  draw?: { voted: boolean; local?: boolean; onToggle: () => void }
}

type View = 'menu' | 'guide' | 'settings' | 'name' | 'report'

/** Меню партії: інструкція, налаштування, зміна нікнейма (в мережі), вихід. Вікно рендериться в body, бо кнопка живе у смузі стану */
export function GameMenu({ nickname, onRename, leaveConfirm, onLeave, onReport, reportHost, draw }: Props) {
  useLang()
  const [open, setOpen] = useState(false)
  const [view, setView] = useState<View>('menu')
  const [draft, setDraft] = useState('')
  const [description, setDescription] = useState('')
  const [reportMsg, setReportMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const close = () => { setOpen(false); setView('menu'); setReportMsg('') }
  const sendReport = async () => {
    if (!onReport) return
    setBusy(true)
    const r = await onReport(description.trim()).catch((e: unknown): Result<{ saved: boolean }> => ({ ok: false, error: e instanceof Error ? e.message : String(e) }))
    setBusy(false)
    setReportMsg(!r.ok ? t('report.failed', { error: tr(r.error) }) : r.saved ? t('report.saved') : '')
  }
  const saveName = () => {
    const name = draft.trim()
    if (!name) return
    localStorage.setItem('player-name', name)
    onRename?.(name)
    close()
  }
  const toggleDraw = () => {
    if (!draw) return
    // Відкликати голос можна без запитань; віддати голос чи закінчити гру нічиєю просимо підтвердити
    if (!draw.voted && !window.confirm(t(draw.local ? 'draw.confirmLocal' : 'draw.confirm'))) return
    close()
    draw.onToggle()
  }
  const leave = () => { if (window.confirm(leaveConfirm ?? t('gameMenu.leaveConfirm'))) { close(); onLeave() } }
  return (
    <>
      <button onClick={() => setOpen(true)}><Menu {...ICON} />{t('app.menu')}</button>
      {open && createPortal(
        <div className="modal-back" onClick={close} onKeyDown={(e) => e.key === 'Escape' && close()}>
          <div className={`modal card${view === 'guide' || view === 'settings' ? ' wide' : ''}`} role="dialog" aria-modal="true" aria-label={t('app.menu')} onClick={(e) => e.stopPropagation()}>
            {view === 'menu' && (
              <>
                <h2>{t('app.menu')}</h2>
                <button className="menu-item" onClick={() => setView('guide')}><span className="menu-title">{t('menu.guide')}</span></button>
                <button className="menu-item" onClick={() => setView('settings')}><span className="menu-title">{t('menu.settings')}</span></button>
                {onRename && <button className="menu-item" onClick={() => { setDraft(nickname ?? ''); setView('name') }}><span className="menu-title">{t('gameMenu.nickname')}</span></button>}
                {draw && <button className="menu-item" onClick={toggleDraw}><span className="menu-title">{t(draw.local ? 'draw.agree' : draw.voted ? 'draw.withdraw' : 'draw.propose')}</span><span className="menu-note">{t(draw.local ? 'draw.noteLocal' : 'draw.note')}</span></button>}
                {onReport && <button className="menu-item" onClick={() => { setReportMsg(''); setView('report') }}><span className="menu-title">{t('gameMenu.report')}</span></button>}
                <button className="menu-item danger" onClick={leave}><span className="menu-title">{t('gameMenu.leave')}</span></button>
                <button className="ghost" onClick={close}>{t('common.close')}</button>
              </>
            )}
            {view === 'name' && (
              <>
                <h2>{t('gameMenu.nickname')}</h2>
                <input className="text-input" autoFocus aria-label={t('lobby.name')} value={draft} maxLength={32}
                  onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && saveName()} />
                <div className="row">
                  <button className="primary" disabled={!draft.trim()} onClick={saveName}>{t('gameMenu.save')}</button>
                  <button className="ghost" onClick={() => setView('menu')}>{t('guide.back')}</button>
                </div>
              </>
            )}
            {view === 'report' && (
              <>
                <h2>{t('report.title')}</h2>
                <label className="menu-note" htmlFor="report-text">{t('report.describe')}</label>
                <textarea id="report-text" className="text-input" rows={6} maxLength={REPORT_DESCRIPTION_MAX} value={description} onChange={(e) => setDescription(e.target.value)} />
                <p className="menu-note">{t(reportHost ? 'report.privacyHost' : 'report.privacy')}</p>
                <div className="row">
                  <button className="primary" disabled={busy} onClick={sendReport}>{t('report.save')}</button>
                  <button className="ghost" onClick={() => setView('menu')}>{t('guide.back')}</button>
                </div>
                {reportMsg && <p className="menu-note" role="status">{reportMsg}</p>}
              </>
            )}
            {view === 'settings' && <SettingsPanel inMatch onBack={() => setView('menu')} />}
            {view === 'guide' && <Guide onBack={() => setView('menu')} />}
          </div>
        </div>,
        document.body
      )}
    </>
  )
}
