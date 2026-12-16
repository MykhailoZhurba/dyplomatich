import { useEffect, useMemo, useState } from 'react'
import { aggregate, type GameRecord, type PowerRecord } from '../shared/stats'
import { getLang, powerName, safe, t, useLang } from './i18n'
import { mapLabel } from './mapRegistry'
import { clearSoloStats, loadSoloStats } from './soloStats'

type Filter = 'all' | 'net' | 'solo'
const RECENT = 20

const when = (ms: number): string => new Date(ms).toLocaleDateString(getLang() === 'en' ? 'en-GB' : 'uk-UA')
const percent = (x: number): string => `${Math.round(x * 100)}%`

/** Переможець у списку партій: держава й хто нею грав */
function winnerLabel(p: PowerRecord): string {
  const who = p.holder.kind === 'human' ? safe(p.holder.name) : p.holder.kind === 'bot' ? t('stats.bot') : ''
  return `${powerName(p.name ? { name: p.name, nameEn: p.nameEn } : undefined, p.power)}${who ? ` (${who})` : ''}`
}

/** Екран «Статистика»: рейтинг за нікнеймами й останні партії. Мережеві записи лежать на ПК хоста, одиночні в localStorage */
export function Stats() {
  useLang()
  const [net, setNet] = useState<GameRecord[]>([])
  const [solo, setSolo] = useState<GameRecord[]>(() => loadSoloStats(localStorage))
  const [filter, setFilter] = useState<Filter>('all')
  const [note, setNote] = useState('')
  useEffect(() => void window.stats?.list().then(setNet), [])

  const records = useMemo(() => {
    const all = filter === 'net' ? net : filter === 'solo' ? solo : [...net, ...solo]
    return [...all].sort((a, b) => b.endedAt - a.endedAt)
  }, [net, solo, filter])
  const table = useMemo(() => aggregate(records), [records])

  const clear = async () => {
    if (!window.confirm(t('stats.clearConfirm'))) return
    const r = await window.stats?.clear()
    clearSoloStats(localStorage)
    setSolo([])
    if (!r || r.ok) setNet([])
    setNote(t(!r || r.ok ? 'stats.cleared' : 'stats.clearFailed'))
  }

  return (
    <div className="menu">
      <section className="card stats">
        <h2>{t('stats.title')}</h2>
        <div className="row" role="group" aria-label={t('stats.filter')}>
          {(['all', 'net', 'solo'] as const).map((f) => (
            <button key={f} className={`small${filter === f ? '' : ' ghost'}`} aria-pressed={filter === f} onClick={() => setFilter(f)}>{t(`stats.filter.${f}`)}</button>
          ))}
        </div>
        {records.length === 0 && <p className="hint">{t('stats.empty')}</p>}
        {table.length > 0 && (
          <table className="stats-table">
            <thead>
              <tr>
                <th>{t('stats.col.player')}</th><th>{t('stats.col.games')}</th><th>{t('stats.col.wins')}</th><th>{t('stats.col.draws')}</th>
                <th>{t('stats.col.rate')}</th><th>{t('stats.col.betrayals')}</th><th title={t('stats.gainHint')}>{t('stats.col.gain')}</th>
              </tr>
            </thead>
            <tbody>
              {table.map((s) => (
                <tr key={s.name.toLowerCase()}>
                  <td>{safe(s.name)}</td><td>{s.games}</td><td>{s.wins}</td><td>{s.draws}</td><td>{percent(s.winRate)}</td><td>{s.betrayals}</td><td>{s.bestGain}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {records.length > 0 && (
          <>
            <h3>{t('stats.recent')}</h3>
            <ul className="stats-recent">
              {records.slice(0, RECENT).map((r) => (
                <li key={r.id}>
                  <strong>{when(r.endedAt)}</strong> · {mapLabel(r.mapId, r.mapTitle)} · {t(`stats.mode.${r.mode}`)} · {t('stats.turns', { n: r.turns })}
                  <div className="hint">{r.drawn ? t('stats.draw') : t('stats.winners')}: {r.powers.filter((p) => r.winners.includes(p.power)).map(winnerLabel).join(', ')}</div>
                </li>
              ))}
            </ul>
          </>
        )}
        <div className="row">
          <button className="small danger" disabled={net.length + solo.length === 0} onClick={() => void clear()}>{t('stats.clear')}</button>
        </div>
        {note && <p className="hint" role="status">{note}</p>}
      </section>
    </div>
  )
}
