import type { Db } from './db/connection'
import type { NotesRepo } from './db/repositories/notes.repo'
import type { SettingsRepo } from './db/repositories/settings.repo'
import type { TasksRepo } from './db/repositories/tasks.repo'
import type { SecretStore } from './services/secret-store'

/** Dépendances partagées par les handlers IPC du processus principal. */
export interface AppContext {
  db: Db
  notes: NotesRepo
  tasks: TasksRepo
  settings: SettingsRepo
  secrets: SecretStore
  dbPath: string
  userDataPath: string
  version: string
}
