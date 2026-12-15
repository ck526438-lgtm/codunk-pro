import { app, BrowserWindow, dialog } from 'electron'
import { join } from 'node:path'
import { errorMessage } from '@shared/errors'
import type { AppContext } from './context'
import { openDatabase } from './db/connection'
import { createNotesRepo } from './db/repositories/notes.repo'
import { createSettingsRepo } from './db/repositories/settings.repo'
import { createTasksRepo } from './db/repositories/tasks.repo'
import { registerIpc } from './ipc/register'
import { applySecurityPolicies } from './security'
import { createSecretStore } from './services/secret-store'
import { createMainWindow } from './window'

// Une seule instance : la seconde tentative refocalise la fenêtre existante.
const gotTheLock = app.requestSingleInstanceLock()

if (!gotTheLock) {
  app.quit()
} else {
  let mainWindow: BrowserWindow | null = null
  let context: AppContext | null = null

  app.on('second-instance', () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  })

  app.whenReady().then(() => {
    try {
      const userDataPath = app.getPath('userData')
      const dbPath = join(userDataPath, 'codunk.db')
      const db = openDatabase(dbPath)

      context = {
        db,
        notes: createNotesRepo(db),
        tasks: createTasksRepo(db),
        settings: createSettingsRepo(db),
        secrets: createSecretStore(join(userDataPath, 'secret.bin')),
        dbPath,
        userDataPath,
        version: app.getVersion(),
      }

      applySecurityPolicies()
      registerIpc(context)

      mainWindow = createMainWindow()
      mainWindow.on('closed', () => {
        mainWindow = null
      })

      // Vérification automatisée de démarrage (utilisée par le script de smoke test).
      if (process.env['CODUNK_SMOKE_TEST'] === '1') {
        mainWindow.once('ready-to-show', () => {
          console.log('[CODUNK] smoke: fenêtre prête')
          setTimeout(() => app.quit(), 1500)
        })
      }
    } catch (error) {
      dialog.showErrorBox(
        'CODUNK PRO — Erreur au démarrage',
        `L'application n'a pas pu démarrer.\n\n${errorMessage(error)}`,
      )
      app.quit()
    }
  })

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createMainWindow()
    }
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })

  app.on('before-quit', () => {
    if (!context) return
    try {
      context.db.close()
    } catch {
      // Fermeture déjà effectuée ou base inaccessible : rien de plus à faire.
    }
    context = null
  })
}
