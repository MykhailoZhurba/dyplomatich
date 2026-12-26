/** Крок «Назви»: поле для кожної провінції, спершу суходіл, у кінці непрохідна земля */
import type { RefObject } from 'react'
import { MAP_LIMITS } from '../../../shared/mapCheck'
import type { Kind, TracedProvince } from '../../../shared/mapTrace/types'
import { provinceName, t, useLang } from '../../i18n'
import { fallbackName } from './traceState'

interface Props {
  provinces: TracedProvince[]
  /** Назви, що їх дав гравець, за номером ділянки */
  names: Map<number, string>
  inputs: RefObject<(HTMLInputElement | null)[]>
  onFocus: (i: number) => void
  onName: (i: number, name: string) => void
  onBlur: () => void
}

const KINDS: Kind[] = ['land', 'sea', 'blocked']
/** Номери ділянок кожного списку в порядку провінцій */
const listed = (provinces: TracedProvince[]): Record<Kind, number[]> => {
  const lists: Record<Kind, number[]> = { land: [], sea: [], blocked: [] }
  provinces.forEach((p, i) => lists[p.water ? 'sea' : p.impassable ? 'blocked' : 'land'].push(i))
  return lists
}

export function NamesPanel({ provinces, names, inputs, onFocus, onName, onBlur }: Props) {
  useLang()
  const lists = listed(provinces)
  const order = KINDS.flatMap((kind) => lists[kind])
  const next = (i: number) => inputs.current[order[(order.indexOf(i) + 1) % order.length]!]?.focus()
  return (
    <>
      {KINDS.map((kind) => lists[kind].length > 0 && (
        <section className="card" key={kind}>
          <h3>{t(`trace.names.${kind}`)}</h3>
          <ul className="trace-names">
            {lists[kind].map((i, n) => {
              const label = provinceName(fallbackName(n + 1, kind))
              return (
                <li key={i}>
                  <input type="text" ref={(el) => void (inputs.current[i] = el)} value={names.get(i) ?? ''} placeholder={label}
                    aria-label={t('trace.names.label', { name: label })} maxLength={MAP_LIMITS.nameLength}
                    onFocus={() => onFocus(i)} onBlur={onBlur} onChange={(e) => onName(i, e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); next(i) } }} />
                </li>
              )
            })}
          </ul>
          {kind === 'blocked' && <p className="hint">{t('trace.names.blockedHint')}</p>}
        </section>
      ))}
      <p className="hint">{t('trace.names.hint')}</p>
    </>
  )
}
