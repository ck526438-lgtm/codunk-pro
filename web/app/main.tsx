import { createRoot } from 'react-dom/client'
import App from '@renderer/App'
import { createWebApi } from '@web/api'
import '@renderer/styles/tokens.css'
import '@renderer/styles/global.css'

// Version navigateur : on installe l'adaptateur local avant de monter l'interface.
if (!window.codunk) {
  window.codunk = createWebApi()
}

const container = document.getElementById('root')

if (!container) {
  throw new Error('Élément #root introuvable dans la page.')
}

createRoot(container).render(<App />)
