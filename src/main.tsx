import '@fontsource-variable/atkinson-hyperlegible-next/wght.css'
import '@fontsource-variable/atkinson-hyperlegible-mono/wght.css'
import { Component } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { replace } from './save'
import './style.css'
import { download } from './ui/Settings'

/** Recrée le jeu quand la partie gardée change, et rattrape une panne au lieu de laisser une page blanche. */
class Root extends Component<object, { game: number; broken: boolean }> {
  state = { game: 0, broken: false }
  static getDerivedStateFromError() {
    return { broken: true }
  }
  restart = () => this.setState(({ game }) => ({ game: game + 1, broken: false }))
  render() {
    if (!this.state.broken) return <App key={this.state.game} onRestart={this.restart} />
    return (
      <main className="broken">
        <h1>Le jeu s’est arrêté</h1>
        <p>Ta partie est gardée. Si ça recommence, télécharge une copie, puis repars de zéro.</p>
        <div className="actions">
          <button type="button" className="main" onClick={this.restart}>Reprendre</button>
          <button type="button" onClick={download}>Télécharger une copie</button>
          <button type="button" onClick={() => { replace(); this.restart() }}>Repartir de zéro</button>
        </div>
      </main>
    )
  }
}

createRoot(document.getElementById('root')!).render(<Root />)
