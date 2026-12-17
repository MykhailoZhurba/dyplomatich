import type { Unit } from '../core'
import { powerName, provinceName, safe, t, unitName } from './i18n'
import type { MapView as View } from './mapData'
import type { ProvinceInfo } from './provinceInfo'

/** Скільки юнітів у рядку «можуть дійти» показуємо, решта згортається в «ще N» */
const MAX_LISTED = 6
const TIP_W = 280
const TIP_H = 220
const OFFSET = 14

/** Куди поставити підказку біля точки (x, y) екрана, щоб вона не вилазила за вікно */
export function tipPosition(x: number, y: number, vw: number, vh: number): { left: number; top: number } {
  const left = x + OFFSET + TIP_W > vw ? Math.max(4, x - OFFSET - TIP_W) : x + OFFSET
  const top = y + OFFSET + TIP_H > vh ? Math.max(4, y - OFFSET - TIP_H) : y + OFFSET
  return { left, top }
}

interface Props {
  info: ProvinceInfo
  view: View
  x: number
  y: number
  /** Ваша мітка на цій провінції */
  note?: string
  /** Після якого ходу ця провінція стане вашою (якщо юніт лишиться) */
  paintTurn?: number
}

/** Підказка над провінцією: власник, ТЦК, юніти й хто може дійти цього ходу. Не ловить мишу, тож не заважає кліку й перетягуванню */
export function ProvinceTip({ info, view, x, y, note, paintTurn }: Props) {
  const pname = (p: string) => powerName(view.powers[p], p)
  const color = (p: string) => view.powers[p]?.color ?? '#888'
  const unitLabel = (u: Unit) => `${unitName(u)} (${pname(u.owner)})`
  const list = (us: Unit[]) => {
    const shown = us.slice(0, MAX_LISTED).map(unitLabel).join(', ')
    return us.length > MAX_LISTED ? `${shown}, ${t('tip.more', { n: us.length - MAX_LISTED })}` : shown
  }
  const { province: p } = info
  const pos = tipPosition(x, y, window.innerWidth, window.innerHeight)
  return (
    <div className="prov-tip" role="tooltip" style={{ ...pos, maxWidth: TIP_W }}>
      <div className="prov-tip-head">
        <b>{provinceName(p)}</b>
        <span>{p.impassable ? t('tip.impassable') : t(`tip.type.${p.type}`)}</span>
      </div>
      {p.type !== 'water' && !p.impassable && (
        <div>{t('tip.owner')} {info.owner
          ? <><i className="prov-tip-dot" style={{ background: color(info.owner) }} />{pname(info.owner)}</>
          : t('tip.neutral')}</div>
      )}
      {p.supplyCenter && <div>{info.homeOf ? t('tip.scHome', { power: pname(info.homeOf) }) : t('tip.scFree')}</div>}
      {paintTurn !== undefined && <div>{t('tip.willPaint', { turn: paintTurn })}</div>}
      {info.units.length > 0 && <div>{t('tip.units')} {list(info.units)}</div>}
      {info.reach.length > 0 && <div>{t('tip.reach')} {list(info.reach)}</div>}
      {info.convoy.length > 0 && <div>{t('tip.convoy')} {list(info.convoy)}</div>}
      {note && <div className="prov-tip-note">{t('tip.note')} {safe(note)}</div>}
    </div>
  )
}
