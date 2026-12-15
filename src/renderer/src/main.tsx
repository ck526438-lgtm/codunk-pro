import { createRoot } from 'react-dom/client'
import App from './App'
import './styles/tokens.css'
import './styles/global.css'

const container = document.getElementById('root')

if (!container) {
  throw new Error("Élément #root introuvable dans la page.")
} else if (!window.codunk) {
  container.textContent =
    "L'API CODUNK PRO n'est pas disponible. Lancez l'application via Electron (npm run dev ou l'installateur)."
  container.className = 'error-screen'
} else {
  createRoot(container).render(<App />)
}
