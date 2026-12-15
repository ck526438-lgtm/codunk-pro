import { IPC } from '@shared/ipc-channels'
import {
  IdSchema,
  NoteCreateSchema,
  NotesListQuerySchema,
  NoteUpdateSchema,
} from '@shared/schemas'
import type { Note } from '@shared/types'
import type { AppContext } from '../context'
import { handle, parseInput } from './helpers'

export function registerNotesHandlers(ctx: AppContext): void {
  handle<Note[]>(IPC.notes.list, (_event, raw) =>
    ctx.notes.list(parseInput(NotesListQuerySchema, raw ?? {})),
  )
  handle<Note | null>(IPC.notes.get, (_event, raw) => ctx.notes.get(parseInput(IdSchema, raw)))
  handle<Note>(IPC.notes.create, (_event, raw) => ctx.notes.create(parseInput(NoteCreateSchema, raw)))
  handle<Note>(IPC.notes.update, (_event, id, raw) =>
    ctx.notes.update(parseInput(IdSchema, id), parseInput(NoteUpdateSchema, raw)),
  )
  handle<void>(IPC.notes.softDelete, (_event, raw) => ctx.notes.softDelete(parseInput(IdSchema, raw)))
  handle<Note>(IPC.notes.restore, (_event, raw) => ctx.notes.restore(parseInput(IdSchema, raw)))
  handle<void>(IPC.notes.purge, (_event, raw) => ctx.notes.purge(parseInput(IdSchema, raw)))
  handle<number>(IPC.notes.purgeTrash, () => ctx.notes.purgeTrash())
}
