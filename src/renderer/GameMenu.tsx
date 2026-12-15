import { useState } from 'react'
import { Guide } from './Guide'
import { getStreamer, setStreamer, t, useLang } from './i18n'

interface Props {
  /** Поточний нікнейм; без нього пункт зміни нікнейма не показується (локальна гра) */
  nickname?: string
  onRename?: (name: string) => void
  leaveConfirm?: string
  onLeave: () => void
}

type View = 'menu' | 'guide' | 'name'

/** Меню партії: інструкція, зміна нікнейма (в мережі), вихід */
export function GameMenu({ nickname, onRename, leaveConfirm, onLeave }: Props) {
  useLang()
  const [open, setOpen] = useState(false)
  const [view, setView] = useState<View>('menu')
  const [draft, setDraft] = useState('')
  const close = () => { setOpen(false); setView('menu') }
  const saveName = () => {
    const name = draft.trim()
    if (!name) return
    localStorage.setItem('player-name', name)
    onRename?.(name)
    close()
  }
  const leave = () => { if (window.confirm(leaveConfirm ?? t('gameMenu.leaveConfirm'))) { close(); onLeave() } }
  return (
    <>
      <button className="small" onClick={() => setOpen(true)}>{t('app.menu')}</button>
      {open && (
        <div className="modal-back" onClick={close} onKeyDown={(e) => e.key === 'Escape' && close()}>
          <div className={`modal card${view === 'guide' ? ' wide' : ''}`} role="dialog" aria-modal="true" aria-label={t('app.menu')} onClick={(e) => e.stopPropagation()}>
            {view === 'menu' && (
              <>
                <h2>{t('app.menu')}</h2>
                <button className="menu-item" onClick={() => setView('guide')}><span className="menu-title">{t('menu.guide')}</span></button>
                {onRename && <button className="menu-item" onClick={() => { setDraft(nickname ?? ''); setView('name') }}><span className="menu-title">{t('gameMenu.nickname')}</span></button>}
                <button className="menu-item" aria-pressed={getStreamer()} onClick={() => setStreamer(!getStreamer())}><span className="menu-title">{t(getStreamer() ? 'streamer.on' : 'streamer.off')}</span><span className="menu-note">{t('streamer.note')}</span></button>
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
            {view === 'guide' && <Guide onBack={() => setView('menu')} />}
          </div>
        </div>
      )}
    </>
  )
}
