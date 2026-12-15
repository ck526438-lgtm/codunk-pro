import Database from 'better-sqlite3'
import { runMigrations } from './migrations'

export type Db = Database.Database

/**
 * Ouvre (ou crée) la base SQLite locale et applique les migrations en attente.
 * `:memory:` est utilisé par les tests unitaires.
 */
export function openDatabase(filePath: string): Db {
  const db = new Database(filePath)
  if (filePath !== ':memory:') {
    db.pragma('journal_mode = WAL')
  }
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  return db
}
