import { AlertTriangle, Home, RotateCw } from 'lucide-react'
import { Component, type ReactNode } from 'react'
import { isChunkError, reloadOnce } from '../lib/update'

/**
 * Rete di sicurezza: se una schermata va in errore, invece dello schermo vuoto
 * mostriamo un messaggio con "Ricarica". Se il problema è un file mancante dopo un
 * aggiornamento, ricarichiamo da soli.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: unknown }> {
  state: { error: unknown } = { error: null }

  static getDerivedStateFromError(error: unknown) {
    return { error }
  }

  componentDidCatch(error: unknown) {
    if (isChunkError(error)) reloadOnce()
    console.error('Errore in una schermata:', error)
  }

  render() {
    if (!this.state.error) return this.props.children
    const chunk = isChunkError(this.state.error)
    return (
      <div className="page-pad narrow-page">
        <div className="empty-state big-empty error-state">
          <AlertTriangle className="empty-icon" />
          <h2>{chunk ? 'C’è una nuova versione dell’app' : 'Qualcosa è andato storto'}</h2>
          <p>
            {chunk
              ? 'Ricarica per usare la versione aggiornata: i tuoi dati sono al sicuro.'
              : 'Questa schermata ha avuto un problema. I tuoi dati sono al sicuro: ricarica o torna alla collezione.'}
          </p>
          <div className="row gap wrap center">
            <button className="btn" onClick={() => window.location.reload()}>
              <RotateCw />
              Ricarica
            </button>
            <button
              className="btn ghost"
              onClick={() => {
                window.location.hash = '#/'
                this.setState({ error: null })
              }}
            >
              <Home />
              Torna alla collezione
            </button>
          </div>
        </div>
      </div>
    )
  }
}
