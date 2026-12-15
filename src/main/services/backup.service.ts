import { AppError } from '@shared/errors'
import { ExportPayloadSchema, SettingInputSchema } from '@shared/schemas'
import type { ExportPayload, ImportResult } from '@shared/types'
import type { Db } from '../db/connection'
import type { NotesRepo } from '../db/repositories/notes.repo'
import type { SettingsRepo } from '../db/repositories/settings.repo'
import type { TasksRepo } from '../db/repositories/tasks.repo'

/** Construit le payload d'export (notes actives, tâches, paramètres non sensibles). */
export function buildExportPayload(
  repos: { notes: NotesRepo; tasks: TasksRepo; settings: SettingsRepo },
): ExportPayload {
  return {
    formatVersion: 1,
    exportedAt: new Date().toISOString(),
    notes: repos.notes.list(),
    tasks: repos.tasks.list(),
    settings: repos.settings.getAll(),
  }
}

/** Valide le contenu d'un fichier d'export ; lève une AppError claire si invalide. */
export function parseExportJson(raw: string): ExportPayload {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new AppError('IMPORT_INVALID', "Le fichier sélectionné n'est pas un JSON valide.")
  }
  const result = ExportPayloadSchema.safeParse(parsed)
  if (!result.success) {
    const issue = result.error.issues[0]
    const where = issue && issue.path.length > 0 ? ` (champ « ${issue.path.join('.')} »)` : ''
    throw new AppError(
      'IMPORT_INVALID',
      `Fichier d'import invalide${where} : ${issue?.message ?? 'structure inattendue'}.`,
    )
  }
  return result.data
}

/**
 * Remplace notes, tâches et paramètres connus par le contenu de l'export.
 * L'opération est atomique : en cas d'échec, la base reste inchangée.
 */
export function importPayload(db: Db, settingsRepo: SettingsRepo, payload: ExportPayload): ImportResult {
  const insertNote = db.prepare(
    `INSERT INTO notes (id, title, content, tags, pinned, created_at, updated_at, deleted_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  )
  const insertTask = db.prepare(
    `INSERT INTO tasks (id, title, description, status, priority, due_date, created_at, updated_at, completed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
  const deleteNotes = db.prepare('DELETE FROM notes')
  const deleteTasks = db.prepare('DELETE FROM tasks')

  const apply = db.transaction(() => {
    deleteNotes.run()
    deleteTasks.run()
    for (const note of payload.notes) {
      insertNote.run(
        note.id,
        note.title || 'Note sans titre',
        note.content,
        JSON.stringify(note.tags),
        note.pinned ? 1 : 0,
        note.createdAt,
        note.updatedAt,
        note.deletedAt,
      )
    }
    for (const task of payload.tasks) {
      insertTask.run(
        task.id,
        task.title,
        task.description,
        task.status,
        task.priority,
        task.dueDate,
        task.createdAt,
        task.updatedAt,
        task.completedAt,
      )
    }
  })
  apply()

  // Paramètres : seules les clés connues et valides sont importées.
  for (const key of ['theme', 'ai.provider', 'ai.baseUrl', 'ai.model'] as const) {
    if (!(key in payload.settings)) continue
    const parsed = SettingInputSchema.safeParse({ key, value: payload.settings[key] })
    if (parsed.success) settingsRepo.set(parsed.data.key, parsed.data.value)
  }

  return {
    imported: true,
    notes: payload.notes.length,
    tasks: payload.tasks.length,
    message: `Import terminé : ${payload.notes.length} note(s) et ${payload.tasks.length} tâche(s).`,
  }
}
