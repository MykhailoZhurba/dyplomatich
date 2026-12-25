/** Крок «Назви»: поле для кожної провінції, спершу суходіл */
import type { RefObject } from 'react'
import { MAP_LIMITS } from '../../../shared/mapCheck'
import type { TracedProvince } from '../../../shared/mapTrace/types'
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

/** Номер ділянки в кожному з двох списків у порядку провінцій */
const listed = (provinces: TracedProvince[]) => {
  const all = provinces.map((p, i) => ({ p, i }))
  return { land: all.filter((x) => !x.p.water), sea: all.filter((x) => x.p.water) }
}

export function NamesPanel({ provinces, names, inputs, onFocus, onName, onBlur }: Props) {
  useLang()
  const lists = listed(provinces)
  const order = [...lists.land, ...lists.sea].map((x) => x.i)
  const next = (i: number) => inputs.current[order[(order.indexOf(i) + 1) % order.length]!]?.focus()
  return (
    <>
      {(['land', 'sea'] as const).map((kind) => lists[kind].length > 0 && (
        <section className="card" key={kind}>
          <h3>{t(`trace.names.${kind}`)}</h3>
          <ul className="trace-names">
            {lists[kind].map(({ i }, n) => {
              const label = provinceName(fallbackName(n + 1, kind === 'sea'))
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
        </section>
      ))}
      <p className="hint">{t('trace.names.hint')}</p>
    </>
  )
}
