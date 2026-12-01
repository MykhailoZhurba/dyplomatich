import { createGame } from '../core'
import { MapView } from './MapView'
import { demoMap, demoView } from './mapData'

export function App() {
  const state = createGame(demoMap)
  return (
    <main style={{ fontFamily: 'sans-serif', padding: 16 }}>
      <h1>Dyplomatich</h1>
      <MapView map={demoMap} view={demoView} state={state} />
    </main>
  )
}
