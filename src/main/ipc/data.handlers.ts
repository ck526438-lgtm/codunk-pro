import { BrowserWindow, dialog } from 'electron'
import { readFile, stat, writeFile } from 'node:fs/promises'
import { AppError, errorMessage } from '@shared/errors'
import { IPC } from '@shared/ipc-channels'
import type { ExportResult, ImportResult } from '@shared/types'
import type { AppContext } from '../context'
import { buildExportPayload, importPayload, parseExportJson } from '../services/backup.service'
import { handle } from './helpers'

const MAX_IMPORT_BYTES = 50 * 1024 * 1024

function todayStamp(): string {
  return new Date().toISOString().slice(0, 10)
}

export function registerDataHandlers(ctx: AppContext): void {
  handle<ExportResult>(IPC.data.exportJson, async (event) => {
    const parent = BrowserWindow.fromWebContents(event.sender)
    const options = {
      title: 'Exporter les données CODUNK PRO',
      defaultPath: `codunk-export-${todayStamp()}.json`,
      filters: [{ name: 'Fichier JSON', extensions: ['json'] }],
    }
    const result = parent ? await dialog.showSaveDialog(parent, options) : await dialog.showSaveDialog(options)
    if (result.canceled || !result.filePath) return { saved: false, filePath: null }

    const payload = buildExportPayload({ notes: ctx.notes, tasks: ctx.tasks, settings: ctx.settings })
    try {
      await writeFile(result.filePath, JSON.stringify(payload, null, 2), 'utf8')
    } catch (error) {
      throw new AppError('FILE_ERROR', `Impossible d'écrire le fichier d'export : ${errorMessage(error)}`)
    }
    return { saved: true, filePath: result.filePath }
  })

  handle<ImportResult>(IPC.data.importJson, async (event) => {
    const parent = BrowserWindow.fromWebContents(event.sender)
    const options = {
      title: 'Importer des données CODUNK PRO',
      properties: ['openFile' as const],
      filters: [{ name: 'Fichier JSON', extensions: ['json'] }],
    }
    const result = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options)
    const filePath = result.filePaths[0]
    if (result.canceled || !filePath) {
      return { imported: false, notes: 0, tasks: 0, message: 'Import annulé.' }
    }

    let raw: string
    try {
      const fileStat = await stat(filePath)
      if (fileStat.size > MAX_IMPORT_BYTES) {
        throw new AppError('IMPORT_INVALID', 'Le fichier dépasse la taille maximale autorisée (50 Mo).')
      }
      raw = await readFile(filePath, 'utf8')
    } catch (error) {
      if (error instanceof AppError) throw error
      throw new AppError('FILE_ERROR', `Impossible de lire le fichier : ${errorMessage(error)}`)
    }

    const payload = parseExportJson(raw)
    return importPayload(ctx.db, ctx.settings, payload)
  })

  handle<ExportResult>(IPC.data.backupDb, async (event) => {
    const parent = BrowserWindow.fromWebContents(event.sender)
    const options = {
      title: 'Sauvegarder la base de données',
      defaultPath: `codunk-backup-${todayStamp()}.db`,
      filters: [{ name: 'Base SQLite', extensions: ['db'] }],
    }
    const result = parent ? await dialog.showSaveDialog(parent, options) : await dialog.showSaveDialog(options)
    if (result.canceled || !result.filePath) return { saved: false, filePath: null }
    try {
      await ctx.db.backup(result.filePath)
    } catch (error) {
      throw new AppError('FILE_ERROR', `Impossible de sauvegarder la base de données : ${errorMessage(error)}`)
    }
    return { saved: true, filePath: result.filePath }
  })
}
