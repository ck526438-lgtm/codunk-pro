import type { z } from 'zod'
import type {
  AiChatInputSchema,
  AiProviderSchema,
  ChatMessageSchema,
  NoteCreateSchema,
  NoteUpdateSchema,
  NotesListQuerySchema,
  SettingInputSchema,
  TaskCreateSchema,
  TaskPrioritySchema,
  TaskStatusSchema,
  TaskUpdateSchema,
  ThemeSchema,
  ExportPayloadSchema,
} from './schemas'
import type { ErrorCode } from './errors'

export type ThemeSetting = z.infer<typeof ThemeSchema>
export type AiProvider = z.infer<typeof AiProviderSchema>
export type TaskPriority = z.infer<typeof TaskPrioritySchema>
export type TaskStatus = z.infer<typeof TaskStatusSchema>

export type NotesListQuery = z.infer<typeof NotesListQuerySchema>
export type NoteCreateInput = z.infer<typeof NoteCreateSchema>
export type NoteUpdateInput = z.infer<typeof NoteUpdateSchema>
export type TaskCreateInput = z.infer<typeof TaskCreateSchema>
export type TaskUpdateInput = z.infer<typeof TaskUpdateSchema>
export type SettingInput = z.infer<typeof SettingInputSchema>
export type ChatMessage = z.infer<typeof ChatMessageSchema>
export type AiChatInput = z.infer<typeof AiChatInputSchema>
export type ExportPayload = z.infer<typeof ExportPayloadSchema>

export interface Note {
  id: string
  title: string
  content: string
  tags: string[]
  pinned: boolean
  createdAt: string
  updatedAt: string
  deletedAt: string | null
}

export interface Task {
  id: string
  title: string
  description: string
  status: TaskStatus
  priority: TaskPriority
  dueDate: string | null
  createdAt: string
  updatedAt: string
  completedAt: string | null
}

/** Configuration IA exposée au renderer : ne contient jamais la clé API. */
export interface AiConfigPublic {
  provider: AiProvider
  baseUrl: string
  model: string
  hasApiKey: boolean
}

export interface AiTestResult {
  ok: boolean
  message: string
}

export interface AiChunkEvent {
  requestId: string
  delta: string
}

export interface AppInfo {
  name: string
  version: string
  license: string
  dbPath: string
  userDataPath: string
  platform: string
}

export interface ExportResult {
  saved: boolean
  filePath: string | null
}

export interface ImportResult {
  imported: boolean
  notes: number
  tasks: number
  message: string
}

export type IpcResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: ErrorCode; message: string } }

/** API typée exposée au renderer via contextBridge (`window.codunk`). */
export interface CodunkApi {
  app: {
    info(): Promise<AppInfo>
  }
  notes: {
    list(query?: NotesListQuery): Promise<Note[]>
    get(id: string): Promise<Note | null>
    create(input: NoteCreateInput): Promise<Note>
    update(id: string, input: NoteUpdateInput): Promise<Note>
    softDelete(id: string): Promise<void>
    restore(id: string): Promise<Note>
    purge(id: string): Promise<void>
    purgeTrash(): Promise<number>
  }
  tasks: {
    list(): Promise<Task[]>
    create(input: TaskCreateInput): Promise<Task>
    update(id: string, input: TaskUpdateInput): Promise<Task>
    remove(id: string): Promise<void>
  }
  settings: {
    getAll(): Promise<Record<string, unknown>>
    set(input: SettingInput): Promise<void>
  }
  ai: {
    getConfig(): Promise<AiConfigPublic>
    setApiKey(key: string): Promise<AiConfigPublic>
    clearApiKey(): Promise<AiConfigPublic>
    testConnection(): Promise<AiTestResult>
    chat(requestId: string, messages: ChatMessage[]): Promise<string>
    cancel(requestId: string): Promise<void>
    onChunk(listener: (event: AiChunkEvent) => void): () => void
  }
  data: {
    exportJson(): Promise<ExportResult>
    importJson(): Promise<ImportResult>
    backupDb(): Promise<ExportResult>
  }
}
