import { useMemo, type ReactNode } from 'react'
import { createGame } from '../../core'
import { MAPS } from '../../shared/maps'
import { t, type Key } from '../i18n'
import { MapView } from '../MapView'
import { EXAMPLES, exampleBox, exampleState, exampleUnits, resolveExample, type MoveExample } from './examples'

const { map, view } = MAPS['europe']!

/** Один приклад: карта з наказами, карта з результатом і пояснення */
function Example({ ex, rich }: { ex: MoveExample; rich: (s: string) => ReactNode }) {
  const pics = useMemo(() => {
    const base = createGame(map)
    return {
      box: exampleBox(view, ex),
      before: exampleState(base, exampleUnits(ex)),
      after: exampleState(base, resolveExample(map, ex).units)
    }
  }, [ex])
  const k = (part: string) => t(`guide.ex.${ex.id}.${part}` as Key)
  return (
    <figure className="guide-example">
      <h3>{k('title')}</h3>
      <div className="guide-example-maps">
        <div>
          <div className="guide-example-cap">{t('guide.ex.orders')}</div>
          <div className="board guide-board"><MapView map={map} view={view} state={pics.before} orders={ex.orders} initialBox={pics.box} /></div>
        </div>
        <div>
          <div className="guide-example-cap">{t('guide.ex.result')}</div>
          <div className="board guide-board"><MapView map={map} view={view} state={pics.after} initialBox={pics.box} /></div>
        </div>
      </div>
      <figcaption>
        <p><b>{t('guide.ex.ordersLabel')}</b> {rich(k('orders'))}</p>
        <p><b>{t('guide.ex.resultLabel')}</b> {rich(k('result'))}</p>
      </figcaption>
    </figure>
  )
}

/** Розділ інструкції з прикладами ходів на карті Європи */
export function Examples({ rich }: { rich: (s: string) => ReactNode }) {
  return (
    <>
      <p>{rich(t('guide.ex.intro'))}</p>
      {EXAMPLES.map((ex) => <Example key={ex.id} ex={ex} rich={rich} />)}
    </>
  )
}
