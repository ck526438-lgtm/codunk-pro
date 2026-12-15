import { randomUUID } from 'node:crypto'
import { AppError } from '@shared/errors'
import type { Note, NoteCreateInput, NotesListQuery, NoteUpdateInput } from '@shared/types'
import type { Db } from '../connection'

interface NoteRow {
  id: string
  title: string
  content: string
  tags: string
  pinned: number
  created_at: string
  updated_at: string
  deleted_at: string | null
}

const SELECT_COLUMNS =
  'id, title, content, tags, pinned, created_at, updated_at, deleted_at'

function parseTags(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (Array.isArray(parsed)) return parsed.filter((tag): tag is string => typeof tag === 'string')
  } catch {
    // Un tableau de tags corrompu ne doit jamais empêcher l'ouverture d'une note.
  }
  return []
}

function mapRow(row: NoteRow): Note {
  return {
    id: row.id,
    title: row.title,
    content: row.content,
    tags: parseTags(row.tags),
    pinned: row.pinned === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  }
}

/**
 * Construit une requête FTS5 sûre à partir de la saisie utilisateur :
 * chaque mot devient un préfixe entre guillemets (`"mot"*`), ce qui neutralise
 * la syntaxe FTS (opérateurs, parenthèses…) et active la recherche par préfixe.
 */
export function buildFtsQuery(input: string): string {
  const tokens = input
    .normalize('NFC')
    .split(/\s+/)
    .map((token) => token.replace(/[^\p{L}\p{N}_-]/gu, ''))
    .filter((token) => token.length > 0)
  return tokens.map((token) => `"${token.replace(/"/g, '""')}"*`).join(' ')
}

export function createNotesRepo(db: Db) {
  const listAllStmt = db.prepare(
    `SELECT ${SELECT_COLUMNS} FROM notes WHERE deleted_at IS NULL ORDER BY pinned DESC, updated_at DESC`,
  )
  const listTrashedStmt = db.prepare(
    `SELECT ${SELECT_COLUMNS} FROM notes WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC`,
  )
  const searchStmt = db.prepare(
    `SELECT n.id, n.title, n.content, n.tags, n.pinned, n.created_at, n.updated_at, n.deleted_at
       FROM notes n
       JOIN notes_fts ON notes_fts.rowid = n.rowid
      WHERE notes_fts MATCH ?
        AND n.deleted_at IS NULL
      ORDER BY n.pinned DESC, n.updated_at DESC`,
  )
  const getStmt = db.prepare(`SELECT ${SELECT_COLUMNS} FROM notes WHERE id = ?`)
  const insertStmt = db.prepare(
    `INSERT INTO notes (id, title, content, tags, pinned, created_at, updated_at, deleted_at)
     VALUES (@id, @title, @content, @tags, @pinned, @createdAt, @updatedAt, NULL)`,
  )
  const softDeleteStmt = db.prepare('UPDATE notes SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL')
  const restoreStmt = db.prepare('UPDATE notes SET deleted_at = NULL, updated_at = ? WHERE id = ? AND deleted_at IS NOT NULL')
  const purgeStmt = db.prepare('DELETE FROM notes WHERE id = ?')
  const purgeTrashStmt = db.prepare('DELETE FROM notes WHERE deleted_at IS NOT NULL')

  function requireNote(id: string): Note {
    const row = getStmt.get(id) as NoteRow | undefined
    if (!row) throw new AppError('NOT_FOUND', 'Note introuvable.')
    return mapRow(row)
  }

  return {
    list(query: NotesListQuery = {}): Note[] {
      const text = query.query?.trim() ?? ''
      let rows: NoteRow[]
      if (query.trashed) {
        rows = listTrashedStmt.all() as NoteRow[]
        if (text) {
          // La recherche FTS n'indexe que les notes actives : en corbeille, filtre simple en mémoire.
          const needle = text.toLocaleLowerCase('fr')
          rows = rows.filter(
            (row) =>
              row.title.toLocaleLowerCase('fr').includes(needle) ||
              row.content.toLocaleLowerCase('fr').includes(needle),
          )
        }
      } else if (text) {
        const fts = buildFtsQuery(text)
        rows = fts ? (searchStmt.all(fts) as NoteRow[]) : []
      } else {
        rows = listAllStmt.all() as NoteRow[]
      }
      let notes = rows.map(mapRow)
      if (query.tag) {
        const tag = query.tag
        notes = notes.filter((note) => note.tags.includes(tag))
      }
      return notes
    },

    get(id: string): Note | null {
      const row = getStmt.get(id) as NoteRow | undefined
      return row ? mapRow(row) : null
    },

    create(input: NoteCreateInput): Note {
      const now = new Date().toISOString()
      const id = randomUUID()
      const title = input.title.trim() || 'Note sans titre'
      const tags = Array.from(new Set(input.tags.map((tag) => tag.trim()).filter(Boolean)))
      insertStmt.run({
        id,
        title,
        content: input.content,
        tags: JSON.stringify(tags),
        pinned: 0,
        createdAt: now,
        updatedAt: now,
      })
      return requireNote(id)
    },

    update(id: string, input: NoteUpdateInput): Note {
      const existing = requireNote(id)
      const next = {
        title: input.title !== undefined ? input.title.trim() || 'Note sans titre' : existing.title,
        content: input.content !== undefined ? input.content : existing.content,
        tags:
          input.tags !== undefined
            ? Array.from(new Set(input.tags.map((tag) => tag.trim()).filter(Boolean)))
            : existing.tags,
        pinned: input.pinned !== undefined ? input.pinned : existing.pinned,
      }
      const updatedAt = new Date().toISOString()
      db.prepare(
        `UPDATE notes
            SET title = @title, content = @content, tags = @tags, pinned = @pinned, updated_at = @updatedAt
          WHERE id = @id`,
      ).run({
        id,
        title: next.title,
        content: next.content,
        tags: JSON.stringify(next.tags),
        pinned: next.pinned ? 1 : 0,
        updatedAt,
      })
      return requireNote(id)
    },

    softDelete(id: string): void {
      requireNote(id)
      const now = new Date().toISOString()
      const result = softDeleteStmt.run(now, now, id)
      if (result.changes === 0) throw new AppError('NOT_FOUND', 'Note introuvable ou déjà supprimée.')
    },

    restore(id: string): Note {
      const existing = requireNote(id)
      if (existing.deletedAt === null) return existing
      restoreStmt.run(new Date().toISOString(), id)
      return requireNote(id)
    },

    purge(id: string): void {
      const result = purgeStmt.run(id)
      if (result.changes === 0) throw new AppError('NOT_FOUND', 'Note introuvable.')
    },

    purgeTrash(): number {
      return purgeTrashStmt.run().changes
    },
  }
}

export type NotesRepo = ReturnType<typeof createNotesRepo>
