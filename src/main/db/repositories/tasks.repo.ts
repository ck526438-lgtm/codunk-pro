import { randomUUID } from 'node:crypto'
import { AppError } from '@shared/errors'
import type { Task, TaskCreateInput, TaskUpdateInput } from '@shared/types'
import type { Db } from '../connection'

interface TaskRow {
  id: string
  title: string
  description: string
  status: Task['status']
  priority: Task['priority']
  due_date: string | null
  created_at: string
  updated_at: string
  completed_at: string | null
}

const SELECT_COLUMNS =
  'id, title, description, status, priority, due_date, created_at, updated_at, completed_at'

function mapRow(row: TaskRow): Task {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    status: row.status,
    priority: row.priority,
    dueDate: row.due_date,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    completedAt: row.completed_at,
  }
}

export function createTasksRepo(db: Db) {
  const listStmt = db.prepare(
    `SELECT ${SELECT_COLUMNS} FROM tasks
      ORDER BY CASE status WHEN 'done' THEN 1 ELSE 0 END, due_date IS NULL, due_date ASC, updated_at DESC`,
  )
  const getStmt = db.prepare(`SELECT ${SELECT_COLUMNS} FROM tasks WHERE id = ?`)
  const insertStmt = db.prepare(
    `INSERT INTO tasks (id, title, description, status, priority, due_date, created_at, updated_at, completed_at)
     VALUES (@id, @title, @description, 'todo', @priority, @dueDate, @createdAt, @updatedAt, NULL)`,
  )
  const deleteStmt = db.prepare('DELETE FROM tasks WHERE id = ?')

  function requireTask(id: string): Task {
    const row = getStmt.get(id) as TaskRow | undefined
    if (!row) throw new AppError('NOT_FOUND', 'Tâche introuvable.')
    return mapRow(row)
  }

  return {
    list(): Task[] {
      return (listStmt.all() as TaskRow[]).map(mapRow)
    },

    get(id: string): Task | null {
      const row = getStmt.get(id) as TaskRow | undefined
      return row ? mapRow(row) : null
    },

    create(input: TaskCreateInput): Task {
      const now = new Date().toISOString()
      const id = randomUUID()
      insertStmt.run({
        id,
        title: input.title.trim(),
        description: input.description,
        priority: input.priority,
        dueDate: input.dueDate,
        createdAt: now,
        updatedAt: now,
      })
      return requireTask(id)
    },

    update(id: string, input: TaskUpdateInput): Task {
      const existing = requireTask(id)
      const now = new Date().toISOString()
      const nextStatus = input.status ?? existing.status
      let completedAt = existing.completedAt
      if (nextStatus === 'done' && existing.status !== 'done') completedAt = now
      if (nextStatus !== 'done') completedAt = null
      db.prepare(
        `UPDATE tasks
            SET title = @title, description = @description, status = @status, priority = @priority,
                due_date = @dueDate, updated_at = @updatedAt, completed_at = @completedAt
          WHERE id = @id`,
      ).run({
        id,
        title: input.title !== undefined ? input.title.trim() : existing.title,
        description: input.description !== undefined ? input.description : existing.description,
        status: nextStatus,
        priority: input.priority ?? existing.priority,
        dueDate: input.dueDate !== undefined ? input.dueDate : existing.dueDate,
        updatedAt: now,
        completedAt,
      })
      return requireTask(id)
    },

    remove(id: string): void {
      const result = deleteStmt.run(id)
      if (result.changes === 0) throw new AppError('NOT_FOUND', 'Tâche introuvable.')
    },
  }
}

export type TasksRepo = ReturnType<typeof createTasksRepo>
