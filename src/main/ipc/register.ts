import { IPC } from '@shared/ipc-channels'
import type { AppInfo } from '@shared/types'
import type { AppContext } from '../context'
import { registerAiHandlers } from './ai.handlers'
import { registerDataHandlers } from './data.handlers'
import { handle } from './helpers'
import { registerNotesHandlers } from './notes.handlers'
import { registerSettingsHandlers } from './settings.handlers'
import { registerTasksHandlers } from './tasks.handlers'

/** Enregistre tous les handlers IPC (liste blanche) avec le contexte applicatif. */
export function registerIpc(ctx: AppContext): void {
  handle<AppInfo>(IPC.app.info, () => ({
    name: 'CODUNK PRO',
    version: ctx.version,
    license: 'MIT',
    dbPath: ctx.dbPath,
    userDataPath: ctx.userDataPath,
    platform: process.platform,
  }))

  registerNotesHandlers(ctx)
  registerTasksHandlers(ctx)
  registerSettingsHandlers(ctx)
  registerAiHandlers(ctx)
  registerDataHandlers(ctx)
}
