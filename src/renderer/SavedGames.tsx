import { useEffect, useState } from 'react'
import type { Result, SavedGameInfo } from '../shared/api'
import { getLang, powerName, t, tr, useLang } from './i18n'
import { getMapPack, mapLabel } from './mapRegistry'
import { PowerIcon } from './PowerIcon'

interface Props {
  disabled: boolean
  onResume: (id: string) => void
  onError: (message: string) => void
}

const when = (ms: number): string => new Date(ms).toLocaleString(getLang() === 'en' ? 'en-GB' : 'uk-UA')

/** Список збережених мережевих ігор на цьому ПК: продовжити, назвати, експортувати, видалити, імпортувати з файлу */
export function SavedGames({ disabled, onResume, onError }: Props) {
  useLang()
  const net = window.net
  const [games, setGames] = useState<SavedGameInfo[]>([])
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null)
  const [note, setNote] = useState('')
  const refresh = () => void net?.savedGames().then(setGames)
  useEffect(refresh, [net])

  const run = async (job: Promise<Result<{ id?: string }>> | undefined): Promise<void> => {
    const r = await job
    onError(r && !r.ok ? tr(r.error) : '')
    setNote(r?.ok && 'id' in r && r.id ? t('lobby.saveImported') : '')
    refresh()
  }
  const rename = async (id: string, text: string) => {
    setEditing(null)
    await run(net?.renameSave(id, text))
  }

  return (
    <div className="saves">
      <h3>{t('lobby.saves')}</h3>
      {games.length === 0 && <p className="hint">{t('lobby.savesEmpty')}</p>}
      {games.map((g) => {
        const powers = g.customMap?.powers ?? getMapPack(g.mapId)?.view.powers
        return (
          <div className="save-row" key={g.id}>
            {editing?.id === g.id ? (
              <form className="row" onSubmit={(e) => { e.preventDefault(); void rename(g.id, editing.text) }}>
                <input autoFocus value={editing.text} maxLength={60} placeholder={t('lobby.saveNamePlaceholder')} aria-label={t('lobby.saveName')} onChange={(e) => setEditing({ id: g.id, text: e.target.value })} />
                <button type="submit" className="small">OK</button>
                <button type="button" className="small ghost" onClick={() => setEditing(null)}>{t('common.back')}</button>
              </form>
            ) : (
              <strong className="save-title">{g.label ?? mapLabel(g.mapId, g.customMap?.title)}</strong>
            )}
            <div className="hint">
              {t('lobby.saveRow', { map: mapLabel(g.mapId, g.customMap?.title), turn: g.turn, phase: t(`phase.${g.phase}`), date: when(g.savedAt) })}
              {g.led && <span className="tag">{t('lobby.ledTag')}</span>}
              {g.over && <span className="tag">{t('lobby.saveOver')}</span>}
            </div>
            <div className="save-seats">
              {g.seats.map((s) => (
                <span key={s.power} className="save-seat">
                  <PowerIcon look={powers?.[s.power]} id={s.power} size={16} powers={powers} />
                  {powerName(powers?.[s.power], s.power)}: {s.player ?? t('lobby.saveBot')}
                </span>
              ))}
            </div>
            <div className="row">
              {!g.over && <button className="small" disabled={disabled} onClick={() => onResume(g.id)}>{t('lobby.resume')}</button>}
              <button className="small ghost" onClick={() => setEditing({ id: g.id, text: g.label ?? '' })}>{t('lobby.saveRename')}</button>
              <button className="small ghost" onClick={() => void run(net?.exportSave(g.id))}>{t('lobby.saveExport')}</button>
              <button className="small danger" onClick={() => { if (window.confirm(t('lobby.saveDeleteConfirm'))) void run(net?.deleteSave(g.id)) }}>{t('lobby.saveDelete')}</button>
            </div>
          </div>
        )
      })}
      <div className="row">
        <button className="small" onClick={() => void run(net?.importSave())}>{t('lobby.saveImport')}</button>
      </div>
      <p className="hint">{t('lobby.saveFileWarn')}</p>
      {note && <p className="hint" role="status">{note}</p>}
      <p className="hint">{t('lobby.resumeHint')}</p>
    </div>
  )
}
