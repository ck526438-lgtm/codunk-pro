import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import type { z } from 'zod'
import { AppError, toAppError } from '@shared/errors'
import type { IpcResult } from '@shared/types'

export type IpcHandler<T> = (event: IpcMainInvokeEvent, ...args: unknown[]) => T | Promise<T>

/**
 * Enregistre un handler IPC qui renvoie toujours une enveloppe `IpcResult` :
 * le renderer ne voit jamais de trace technique brute, seulement un message français.
 */
export function handle<T>(channel: string, handler: IpcHandler<T>): void {
  ipcMain.removeHandler(channel)
  ipcMain.handle(channel, async (event, ...args: unknown[]): Promise<IpcResult<T>> => {
    try {
      const data = await handler(event, ...args)
      return { ok: true, data }
    } catch (error) {
      const appError = toAppError(error)
      console.error(`[IPC ${channel}] ${appError.code} — ${appError.message}`)
      return { ok: false, error: { code: appError.code, message: appError.message } }
    }
  })
}

/** Valide une entrée IPC avec Zod et lève une AppError explicite en cas d'échec. */
export function parseInput<S extends z.ZodType>(schema: S, value: unknown): z.infer<S> {
  const result = schema.safeParse(value)
  if (!result.success) {
    const issue = result.error.issues[0]
    const where = issue && issue.path.length > 0 ? ` (champ « ${issue.path.join('.')} »)` : ''
    throw new AppError('VALIDATION', `Données invalides${where} : ${issue?.message ?? 'format incorrect'}.`)
  }
  return result.data
}
