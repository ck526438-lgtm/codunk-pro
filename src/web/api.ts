import type { z } from 'zod'
import { AppError } from '@shared/errors'
import {
  AiChatInputSchema,
  AiProviderSchema,
  ApiKeySchema,
  NoteCreateSchema,
  NotesListQuerySchema,
  NoteUpdateSchema,
  SettingInputSchema,
  TaskCreateSchema,
  TaskUpdateSchema,
} from '@shared/schemas'
import type {
  AiChunkEvent,
  AiConfigPublic,
  AppInfo,
  CodunkApi,
  ExportPayload,
  ExportResult,
  ImportResult,
  Note,
  NoteCreateInput,
  NotesListQuery,
  NoteUpdateInput,
  Task,
  TaskCreateInput,
  TaskUpdateInput,
} from '@shared/types'
import {
  defaultBaseUrl,
  defaultModel,
  resolveRuntimeConfig,
  streamChat,
  testConnection,
  type StoredAiSettings,
} from '@main/services/ai.service'
import { parseExportJson } from '@main/services/backup.service'

/**
 * Implémentation navigateur de l'API CODUNK PRO (GitHub Pages).
 * Les données restent dans le localStorage de l'utilisateur : aucune donnée
 * n'est envoyée à un serveur, sauf vers le fournisseur d'IA configuré.
 */

const NAMESPACE = 'codunk.web.v1'
const STORAGE_KEYS = {
  notes: `${NAMESPACE}.notes`,
  tasks: `${NAMESPACE}.tasks`,
  settings: `${NAMESPACE}.settings`,
  apiKey: `${NAMESPACE}.apiKey`,
} as const

const APP_INFO: AppInfo = {
  name: 'CODUNK PRO',
  version: '1.0.0',
  license: 'MIT',
  dbPath: 'localStorage (navigateur)',
  userDataPath: 'Stockage local du navigateur',
  platform: 'web',
}

function parseWith<S extends z.ZodType>(schema: S, value: unknown): z.infer<S> {
  const result = schema.safeParse(value)
  if (result.success) return result.data
  const issue = result.error.issues[0]
  const where = issue && issue.path.length > 0 ? ` (champ « ${issue.path.join('.')} »)` : ''
  throw new AppError('VALIDATION', `Données invalides${where} : ${issue?.message ?? 'valeur inattendue'}.`)
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    throw new AppError(
      'DB_ERROR',
      "L'espace de stockage du navigateur est plein ou indisponible. Exportez puis supprimez des données.",
    )
  }
}

function newId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/** Minuscules sans accents, pour une recherche insensible à la casse et aux diacritiques. */
function normalizeText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
}

function matchesTokens(note: Note, tokens: string[]): boolean {
  if (tokens.length === 0) return true
  const haystack = `${normalizeText(note.title)} ${normalizeText(note.content)}`
  return tokens.every((token) => haystack.includes(token))
}

function cloneNote(note: Note): Note {
  return { ...note, tags: [...note.tags] }
}

function cloneTask(task: Task): Task {
  return { ...task }
}

// --- Notes -------------------------------------------------------------------

function readNotes(): Note[] {
  const raw = readJson<Note[]>(STORAGE_KEYS.notes, [])
  return Array.isArray(raw) ? raw.filter((note) => note && typeof note.id === 'string') : []
}

function writeNotes(notes: Note[]): void {
  writeJson(STORAGE_KEYS.notes, notes)
}

function requireNote(notes: Note[], id: string): Note {
  const note = notes.find((item) => item.id === id)
  if (!note) throw new AppError('NOT_FOUND', 'Note introuvable.')
  return note
}

function sortActive(notes: Note[]): Note[] {
  return [...notes].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
    return a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0
  })
}

function listNotes(rawQuery?: NotesListQuery): Note[] {
  const query = parseWith(NotesListQuerySchema, rawQuery ?? {})
  const text = query.query?.trim() ?? ''
  const tokens = text ? normalizeText(text).split(/\s+/).filter(Boolean) : []
  const all = readNotes()
  let notes = query.trashed
    ? all.filter((note) => note.deletedAt !== null).filter((note) => matchesTokens(note, tokens))
    : sortActive(all.filter((note) => note.deletedAt === null).filter((note) => matchesTokens(note, tokens)))
  if (query.trashed) {
    notes = [...notes].sort((a, b) => ((a.deletedAt ?? '') < (b.deletedAt ?? '') ? 1 : -1))
  }
  if (query.tag) notes = notes.filter((note) => note.tags.includes(query.tag as string))
  return notes.map(cloneNote)
}

function createNote(input: NoteCreateInput): Note {
  const parsed = parseWith(NoteCreateSchema, input)
  const now = new Date().toISOString()
  const note: Note = {
    id: newId(),
    title: parsed.title.trim() || 'Note sans titre',
    content: parsed.content,
    tags: Array.from(new Set(parsed.tags.map((tag) => tag.trim()).filter(Boolean))),
    pinned: false,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  }
  const notes = readNotes()
  notes.push(note)
  writeNotes(notes)
  return cloneNote(note)
}

function updateNote(id: string, input: NoteUpdateInput): Note {
  const parsed = parseWith(NoteUpdateSchema, input)
  const notes = readNotes()
  const existing = requireNote(notes, id)
  const next: Note = {
    ...existing,
    title: parsed.title !== undefined ? parsed.title.trim() || 'Note sans titre' : existing.title,
    content: parsed.content !== undefined ? parsed.content : existing.content,
    tags:
      parsed.tags !== undefined
        ? Array.from(new Set(parsed.tags.map((tag) => tag.trim()).filter(Boolean)))
        : existing.tags,
    pinned: parsed.pinned !== undefined ? parsed.pinned : existing.pinned,
    updatedAt: new Date().toISOString(),
  }
  writeNotes(notes.map((note) => (note.id === id ? next : note)))
  return cloneNote(next)
}

function softDeleteNote(id: string): void {
  const notes = readNotes()
  const existing = requireNote(notes, id)
  if (existing.deletedAt !== null) throw new AppError('NOT_FOUND', 'Note introuvable ou déjà supprimée.')
  const now = new Date().toISOString()
  writeNotes(notes.map((note) => (note.id === id ? { ...note, deletedAt: now, updatedAt: now } : note)))
}

function restoreNote(id: string): Note {
  const notes = readNotes()
  const existing = requireNote(notes, id)
  if (existing.deletedAt === null) return cloneNote(existing)
  const restored: Note = { ...existing, deletedAt: null, updatedAt: new Date().toISOString() }
  writeNotes(notes.map((note) => (note.id === id ? restored : note)))
  return cloneNote(restored)
}

function purgeNote(id: string): void {
  const notes = readNotes()
  requireNote(notes, id)
  writeNotes(notes.filter((note) => note.id !== id))
}

function purgeTrash(): number {
  const notes = readNotes()
  const remaining = notes.filter((note) => note.deletedAt === null)
  writeNotes(remaining)
  return notes.length - remaining.length
}

// --- Tâches ------------------------------------------------------------------

function readTasks(): Task[] {
  const raw = readJson<Task[]>(STORAGE_KEYS.tasks, [])
  return Array.isArray(raw) ? raw.filter((task) => task && typeof task.id === 'string') : []
}

function writeTasks(tasks: Task[]): void {
  writeJson(STORAGE_KEYS.tasks, tasks)
}

function requireTask(tasks: Task[], id: string): Task {
  const task = tasks.find((item) => item.id === id)
  if (!task) throw new AppError('NOT_FOUND', 'Tâche introuvable.')
  return task
}

/** Même ordre que SQLite : non terminées d'abord, sans échéance en dernier, échéance croissante. */
function sortTasks(tasks: Task[]): Task[] {
  return [...tasks].sort((a, b) => {
    const doneA = a.status === 'done' ? 1 : 0
    const doneB = b.status === 'done' ? 1 : 0
    if (doneA !== doneB) return doneA - doneB
    if ((a.dueDate === null) !== (b.dueDate === null)) return a.dueDate === null ? 1 : -1
    if (a.dueDate !== null && b.dueDate !== null && a.dueDate !== b.dueDate) {
      return a.dueDate < b.dueDate ? -1 : 1
    }
    return a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0
  })
}

function createTask(input: TaskCreateInput): Task {
  const parsed = parseWith(TaskCreateSchema, input)
  const now = new Date().toISOString()
  const task: Task = {
    id: newId(),
    title: parsed.title.trim(),
    description: parsed.description,
    status: 'todo',
    priority: parsed.priority,
    dueDate: parsed.dueDate,
    createdAt: now,
    updatedAt: now,
    completedAt: null,
  }
  const tasks = readTasks()
  tasks.push(task)
  writeTasks(tasks)
  return cloneTask(task)
}

function updateTask(id: string, input: TaskUpdateInput): Task {
  const parsed = parseWith(TaskUpdateSchema, input)
  const tasks = readTasks()
  const existing = requireTask(tasks, id)
  const now = new Date().toISOString()
  const nextStatus = parsed.status ?? existing.status
  let completedAt = existing.completedAt
  if (nextStatus === 'done' && existing.status !== 'done') completedAt = now
  if (nextStatus !== 'done') completedAt = null
  const next: Task = {
    ...existing,
    title: parsed.title !== undefined ? parsed.title.trim() : existing.title,
    description: parsed.description !== undefined ? parsed.description : existing.description,
    status: nextStatus,
    priority: parsed.priority ?? existing.priority,
    dueDate: parsed.dueDate !== undefined ? parsed.dueDate : existing.dueDate,
    updatedAt: now,
    completedAt,
  }
  writeTasks(tasks.map((task) => (task.id === id ? next : task)))
  return cloneTask(next)
}

function removeTask(id: string): void {
  const tasks = readTasks()
  requireTask(tasks, id)
  writeTasks(tasks.filter((task) => task.id !== id))
}

// --- Paramètres et IA --------------------------------------------------------

function readSettings(): Record<string, unknown> {
  const raw = readJson<Record<string, unknown>>(STORAGE_KEYS.settings, {})
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
}

function writeSettings(settings: Record<string, unknown>): void {
  writeJson(STORAGE_KEYS.settings, settings)
}

function storedAiSettings(): StoredAiSettings {
  const settings = readSettings()
  const provider = AiProviderSchema.safeParse(settings['ai.provider'])
  return {
    provider: provider.success ? provider.data : 'none',
    baseUrl: typeof settings['ai.baseUrl'] === 'string' ? settings['ai.baseUrl'] : '',
    model: typeof settings['ai.model'] === 'string' ? settings['ai.model'] : '',
  }
}

function storedApiKey(): string | null {
  const value = readJson<unknown>(STORAGE_KEYS.apiKey, null)
  return typeof value === 'string' && value.length > 0 ? value : null
}

function publicAiConfig(): AiConfigPublic {
  const stored = storedAiSettings()
  return {
    provider: stored.provider,
    baseUrl: stored.baseUrl.trim() || defaultBaseUrl(stored.provider),
    model: stored.model.trim() || defaultModel(stored.provider),
    hasApiKey: storedApiKey() !== null,
  }
}

// --- Données : export / import -----------------------------------------------

function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1500)
}

function buildPayload(includeTrash: boolean): ExportPayload {
  const notes = readNotes()
  return {
    formatVersion: 1,
    exportedAt: new Date().toISOString(),
    notes: includeTrash ? notes : sortActive(notes.filter((note) => note.deletedAt === null)),
    tasks: sortTasks(readTasks()),
    settings: readSettings(),
  }
}

function pickJsonFile(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.json,application/json'
    input.style.display = 'none'
    document.body.appendChild(input)
    let settled = false
    const finish = (file: File | null): void => {
      if (settled) return
      settled = true
      input.remove()
      resolve(file)
    }
    input.addEventListener('change', () => finish(input.files?.[0] ?? null), { once: true })
    input.addEventListener('cancel', () => finish(null), { once: true })
    input.click()
  })
}

const MAX_IMPORT_BYTES = 50 * 1024 * 1024
const KNOWN_SETTING_KEYS = ['theme', 'ai.provider', 'ai.baseUrl', 'ai.model'] as const

async function importJson(): Promise<ImportResult> {
  const file = await pickJsonFile()
  if (!file) return { imported: false, notes: 0, tasks: 0, message: 'Import annulé.' }
  if (file.size > MAX_IMPORT_BYTES) {
    throw new AppError('IMPORT_INVALID', 'Le fichier dépasse la taille maximale autorisée (50 Mo).')
  }
  const payload = parseExportJson(await file.text())
  writeNotes(payload.notes.map(cloneNote))
  writeTasks(payload.tasks.map(cloneTask))
  const settings = readSettings()
  for (const key of KNOWN_SETTING_KEYS) {
    if (!(key in payload.settings)) continue
    const parsed = SettingInputSchema.safeParse({ key, value: payload.settings[key] })
    if (parsed.success) settings[parsed.data.key] = parsed.data.value
  }
  writeSettings(settings)
  return {
    imported: true,
    notes: payload.notes.length,
    tasks: payload.tasks.length,
    message: `Import terminé : ${payload.notes.length} note(s) et ${payload.tasks.length} tâche(s).`,
  }
}

// --- API publique ------------------------------------------------------------

export function createWebApi(): CodunkApi {
  const chunkListeners = new Set<(event: AiChunkEvent) => void>()
  const activeRequests = new Map<string, AbortController>()

  const emitChunk = (event: AiChunkEvent): void => {
    for (const listener of chunkListeners) listener(event)
  }

  return {
    app: {
      info: async () => ({ ...APP_INFO }),
    },

    notes: {
      list: async (query?: NotesListQuery) => listNotes(query),
      get: async (id: string) => {
        const note = readNotes().find((item) => item.id === id)
        return note ? cloneNote(note) : null
      },
      create: async (input: NoteCreateInput) => createNote(input),
      update: async (id: string, input: NoteUpdateInput) => updateNote(id, input),
      softDelete: async (id: string) => softDeleteNote(id),
      restore: async (id: string) => restoreNote(id),
      purge: async (id: string) => purgeNote(id),
      purgeTrash: async () => purgeTrash(),
    },

    tasks: {
      list: async () => sortTasks(readTasks()).map(cloneTask),
      create: async (input: TaskCreateInput) => createTask(input),
      update: async (id: string, input: TaskUpdateInput) => updateTask(id, input),
      remove: async (id: string) => removeTask(id),
    },

    settings: {
      getAll: async () => ({ ...readSettings() }),
      set: async (input) => {
        const parsed = parseWith(SettingInputSchema, input)
        const settings = readSettings()
        settings[parsed.key] = parsed.value
        writeSettings(settings)
      },
    },

    ai: {
      getConfig: async () => publicAiConfig(),
      setApiKey: async (rawKey: string) => {
        const key = parseWith(ApiKeySchema, rawKey)
        writeJson(STORAGE_KEYS.apiKey, key)
        return publicAiConfig()
      },
      clearApiKey: async () => {
        localStorage.removeItem(STORAGE_KEYS.apiKey)
        return publicAiConfig()
      },
      testConnection: async () => testConnection({ stored: storedAiSettings(), apiKey: storedApiKey() }),
      chat: async (requestId: string, messages) => {
        const input = parseWith(AiChatInputSchema, { requestId, messages })
        const stored = storedAiSettings()
        const config = resolveRuntimeConfig(stored)
        const controller = new AbortController()
        activeRequests.set(input.requestId, controller)
        try {
          return await streamChat({
            config,
            apiKey: stored.provider === 'openai-compatible' ? storedApiKey() : null,
            messages: input.messages,
            onDelta: (delta) => emitChunk({ requestId: input.requestId, delta }),
            signal: controller.signal,
          })
        } finally {
          activeRequests.delete(input.requestId)
        }
      },
      cancel: async (requestId: string) => {
        activeRequests.get(requestId)?.abort()
      },
      onChunk: (listener) => {
        chunkListeners.add(listener)
        return () => {
          chunkListeners.delete(listener)
        }
      },
    },

    data: {
      exportJson: async (): Promise<ExportResult> => {
        const filename = `codunk-export-${new Date().toISOString().slice(0, 10)}.json`
        downloadTextFile(filename, JSON.stringify(buildPayload(false), null, 2), 'application/json')
        return { saved: true, filePath: filename }
      },
      importJson,
      backupDb: async (): Promise<ExportResult> => {
        // Pas de fichier SQLite dans le navigateur : sauvegarde JSON complète (corbeille incluse).
        const filename = `codunk-backup-${new Date().toISOString().slice(0, 10)}.json`
        downloadTextFile(filename, JSON.stringify(buildPayload(true), null, 2), 'application/json')
        return { saved: true, filePath: filename }
      },
    },
  }
}
