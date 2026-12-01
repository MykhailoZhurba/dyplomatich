import { LocalGame } from './LocalGame'
import { demoMap, demoView } from './mapData'

export function App() {
  return (
    <main style={{ fontFamily: 'sans-serif', padding: 16 }}>
      <h1>Dyplomatich</h1>
      <LocalGame map={demoMap} view={demoView} />
    </main>
  )
}
