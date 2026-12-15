import { IPC } from '@shared/ipc-channels'
import { IdSchema, TaskCreateSchema, TaskUpdateSchema } from '@shared/schemas'
import type { Task } from '@shared/types'
import type { AppContext } from '../context'
import { handle, parseInput } from './helpers'

export function registerTasksHandlers(ctx: AppContext): void {
  handle<Task[]>(IPC.tasks.list, () => ctx.tasks.list())
  handle<Task>(IPC.tasks.create, (_event, raw) => ctx.tasks.create(parseInput(TaskCreateSchema, raw)))
  handle<Task>(IPC.tasks.update, (_event, id, raw) =>
    ctx.tasks.update(parseInput(IdSchema, id), parseInput(TaskUpdateSchema, raw)),
  )
  handle<void>(IPC.tasks.delete, (_event, raw) => ctx.tasks.remove(parseInput(IdSchema, raw)))
}
