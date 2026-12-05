import { memo, useMemo } from 'react'
import { createGame } from '../core'
import { DEFAULT_MAP_ID, MAPS } from './mapData'
import { MapView } from './MapView'

/** Напівпрозорий статичний фон меню: та сама карта, що й у грі. Без взаємодії, малюється один раз. */
export const Backdrop = memo(function Backdrop() {
  const { map, view } = MAPS[DEFAULT_MAP_ID]!
  const state = useMemo(() => createGame(map), [map])
  // Карта заповнює екран повністю (як background-size: cover), зайве обрізається
  const ratio = view.width / view.height
  return (
    <div className="backdrop" aria-hidden="true" style={{ aspectRatio: String(ratio), width: `max(100vw, calc(100vh * ${ratio}))` }}>
      <MapView map={map} view={view} state={state} />
    </div>
  )
})
