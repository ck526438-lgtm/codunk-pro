import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { IPC } from '@shared/ipc-channels'
import type { AiChunkEvent, CodunkApi, IpcResult } from '@shared/types'

/**
 * Appelle un canal IPC et déballe l'enveloppe `IpcResult` : le renderer reçoit
 * soit la donnée, soit une Error avec le message français et le code d'erreur.
 */
async function invoke<T>(channel: string, ...args: unknown[]): Promise<T> {
  const result = (await ipcRenderer.invoke(channel, ...args)) as IpcResult<T> | undefined
  if (!result || typeof result !== 'object' || !('ok' in result)) {
    throw new Error('Réponse invalide du processus principal.')
  }
  if (!result.ok) {
    const error = new Error(result.error.message) as Error & { code?: string }
    error.code = result.error.code
    throw error
  }
  return result.data
}

const api: CodunkApi = {
  app: {
    info: () => invoke(IPC.app.info),
  },
  notes: {
    list: (query) => invoke(IPC.notes.list, query ?? {}),
    get: (id) => invoke(IPC.notes.get, id),
    create: (input) => invoke(IPC.notes.create, input),
    update: (id, input) => invoke(IPC.notes.update, id, input),
    softDelete: (id) => invoke(IPC.notes.softDelete, id),
    restore: (id) => invoke(IPC.notes.restore, id),
    purge: (id) => invoke(IPC.notes.purge, id),
    purgeTrash: () => invoke(IPC.notes.purgeTrash),
  },
  tasks: {
    list: () => invoke(IPC.tasks.list),
    create: (input) => invoke(IPC.tasks.create, input),
    update: (id, input) => invoke(IPC.tasks.update, id, input),
    remove: (id) => invoke(IPC.tasks.delete, id),
  },
  settings: {
    getAll: () => invoke(IPC.settings.getAll),
    set: (input) => invoke(IPC.settings.set, input),
  },
  ai: {
    getConfig: () => invoke(IPC.ai.getConfig),
    setApiKey: (key) => invoke(IPC.ai.setApiKey, key),
    clearApiKey: () => invoke(IPC.ai.clearApiKey),
    testConnection: () => invoke(IPC.ai.testConnection),
    chat: (requestId, messages) => invoke(IPC.ai.chat, { requestId, messages }),
    cancel: (requestId) => invoke(IPC.ai.cancel, requestId),
    onChunk: (listener) => {
      const wrapped = (_event: IpcRendererEvent, payload: AiChunkEvent): void => {
        listener(payload)
      }
      ipcRenderer.on(IPC.ai.chunk, wrapped)
      return () => {
        ipcRenderer.removeListener(IPC.ai.chunk, wrapped)
      }
    },
  },
  data: {
    exportJson: () => invoke(IPC.data.exportJson),
    importJson: () => invoke(IPC.data.importJson),
    backupDb: () => invoke(IPC.data.backupDb),
  },
}

contextBridge.exposeInMainWorld('codunk', api)
