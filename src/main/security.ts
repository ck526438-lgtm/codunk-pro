import { app, shell } from 'electron'

function isAllowedExternalUrl(rawUrl: string): boolean {
  try {
    const url = new URL(rawUrl)
    return url.protocol === 'https:'
  } catch {
    return false
  }
}

/**
 * Verrouille la navigation : aucune fenêtre popup, aucun lien externe en http,
 * navigation interne uniquement (serveur de dev en mode développement).
 */
export function applySecurityPolicies(): void {
  app.on('web-contents-created', (_event, contents) => {
    contents.setWindowOpenHandler(({ url }) => {
      if (isAllowedExternalUrl(url)) void shell.openExternal(url)
      return { action: 'deny' }
    })

    contents.on('will-navigate', (event, url) => {
      const devServerUrl = process.env['ELECTRON_RENDERER_URL']
      if (devServerUrl && url.startsWith(devServerUrl)) return
      const current = contents.getURL()
      if (current && url === current) return
      event.preventDefault()
      if (isAllowedExternalUrl(url)) void shell.openExternal(url)
    })

    contents.on('will-attach-webview', (event) => {
      event.preventDefault()
    })

    contents.session.setPermissionRequestHandler((_webContents, _permission, callback) => {
      // Aucune permission matérielle (caméra, micro, géolocalisation…) n'est nécessaire.
      callback(false)
    })
  })
}
