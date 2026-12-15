import { Component, type ErrorInfo, type ReactNode } from 'react'
import { AlertTriangle, RefreshCw } from 'lucide-react'

interface Props {
  children: ReactNode
}

interface State {
  error: Error | null
}

/** Filet de sécurité : une erreur de rendu n'efface jamais toute la fenêtre. */
export class ErrorBoundary extends Component<Props, State> {
  override state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("[CODUNK] Erreur d'interface :", error, info.componentStack)
  }

  override render(): ReactNode {
    if (!this.state.error) return this.props.children
    return (
      <div className="error-screen" role="alert">
        <AlertTriangle size={36} aria-hidden="true" />
        <h2>Une erreur d'affichage est survenue</h2>
        <p>{this.state.error.message || 'Erreur inconnue.'}</p>
        <button
          type="button"
          className="btn btn--primary btn--md"
          onClick={() => window.location.reload()}
        >
          <RefreshCw size={16} aria-hidden="true" />
          <span>Recharger l'interface</span>
        </button>
      </div>
    )
  }
}
