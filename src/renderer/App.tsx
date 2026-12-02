import { LocalGame } from './LocalGame'
import { demoMap, demoView } from './mapData'

export function App() {
  return (
    <main className="app">
      <header className="app-header">
        <h1><span className="logo">◆</span> Dyplomatich</h1>
      </header>
      <LocalGame map={demoMap} view={demoView} />
    </main>
  )
}
