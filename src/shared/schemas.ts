import { z } from 'zod'

const MAX_NOTE_TITLE = 200
const MAX_NOTE_CONTENT = 1_000_000
const MAX_TAGS = 30
const MAX_TAG_LENGTH = 40
const MAX_TASK_TITLE = 200
const MAX_TASK_DESCRIPTION = 5_000

export const IdSchema = z.uuid('Identifiant invalide')

export const IsoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date attendue au format AAAA-MM-JJ')

const TagSchema = z
  .string()
  .trim()
  .min(1, 'Un tag ne peut pas être vide')
  .max(MAX_TAG_LENGTH, `Un tag ne doit pas dépasser ${MAX_TAG_LENGTH} caractères`)

const NoteTitleSchema = z
  .string()
  .trim()
  .max(MAX_NOTE_TITLE, `Le titre ne doit pas dépasser ${MAX_NOTE_TITLE} caractères`)

const NoteContentSchema = z
  .string()
  .max(MAX_NOTE_CONTENT, 'Le contenu de la note est trop volumineux (1 Mo maximum)')

// --- Notes ------------------------------------------------------------------

export const NoteCreateSchema = z.object({
  title: NoteTitleSchema.default('Note sans titre'),
  content: NoteContentSchema.default(''),
  tags: z.array(TagSchema).max(MAX_TAGS, `Maximum ${MAX_TAGS} tags par note`).default([]),
})

export const NoteUpdateSchema = z
  .object({
    title: NoteTitleSchema.optional(),
    content: NoteContentSchema.optional(),
    tags: z.array(TagSchema).max(MAX_TAGS, `Maximum ${MAX_TAGS} tags par note`).optional(),
    pinned: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Aucune modification fournie',
  })

export const NotesListQuerySchema = z.object({
  query: z.string().trim().max(200, 'La recherche est limitée à 200 caractères').optional(),
  tag: z.string().trim().max(MAX_TAG_LENGTH).optional(),
  trashed: z.boolean().optional(),
})

// --- Tâches -----------------------------------------------------------------

export const TaskPrioritySchema = z.enum(['low', 'medium', 'high'])
export const TaskStatusSchema = z.enum(['todo', 'doing', 'done'])

const TaskTitleSchema = z
  .string()
  .trim()
  .min(1, 'Le titre de la tâche est obligatoire')
  .max(MAX_TASK_TITLE, `Le titre ne doit pas dépasser ${MAX_TASK_TITLE} caractères`)

const TaskDescriptionSchema = z
  .string()
  .max(MAX_TASK_DESCRIPTION, `La description ne doit pas dépasser ${MAX_TASK_DESCRIPTION} caractères`)

export const TaskCreateSchema = z.object({
  title: TaskTitleSchema,
  description: TaskDescriptionSchema.default(''),
  priority: TaskPrioritySchema.default('medium'),
  dueDate: IsoDateSchema.nullable().default(null),
})

export const TaskUpdateSchema = z
  .object({
    title: TaskTitleSchema.optional(),
    description: TaskDescriptionSchema.optional(),
    status: TaskStatusSchema.optional(),
    priority: TaskPrioritySchema.optional(),
    dueDate: IsoDateSchema.nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Aucune modification fournie',
  })

// --- Paramètres -------------------------------------------------------------

export const ThemeSchema = z.enum(['light', 'dark', 'system'])
export const AiProviderSchema = z.enum(['none', 'ollama', 'openai-compatible'])

export const SettingInputSchema = z.discriminatedUnion('key', [
  z.object({ key: z.literal('theme'), value: ThemeSchema }),
  z.object({ key: z.literal('ai.provider'), value: AiProviderSchema }),
  z.object({ key: z.literal('ai.baseUrl'), value: z.string().trim().max(500, 'Adresse trop longue') }),
  z.object({ key: z.literal('ai.model'), value: z.string().trim().max(200, 'Nom de modèle trop long') }),
])

// --- Assistant IA -----------------------------------------------------------

export const ApiKeySchema = z
  .string()
  .trim()
  .min(1, 'La clé API ne peut pas être vide')
  .max(500, 'La clé API est trop longue')

export const ChatMessageSchema = z.object({
  role: z.enum(['system', 'user', 'assistant']),
  content: z.string().min(1, 'Un message ne peut pas être vide').max(32_000, 'Message trop long (32 000 caractères maximum)'),
})

export const AiChatInputSchema = z.object({
  requestId: IdSchema,
  messages: z.array(ChatMessageSchema).min(1, 'Aucun message à envoyer').max(60, 'Trop de messages dans la conversation'),
})

// --- Export / import --------------------------------------------------------

const ExportNoteSchema = z.object({
  id: z.string().min(1),
  title: z.string().max(MAX_NOTE_TITLE),
  content: z.string().max(MAX_NOTE_CONTENT),
  tags: z.array(TagSchema).max(MAX_TAGS),
  pinned: z.boolean(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  deletedAt: z.string().nullable(),
})

const ExportTaskSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1).max(MAX_TASK_TITLE),
  description: z.string().max(MAX_TASK_DESCRIPTION),
  status: TaskStatusSchema,
  priority: TaskPrioritySchema,
  dueDate: IsoDateSchema.nullable(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  completedAt: z.string().nullable(),
})

export const ExportPayloadSchema = z.object({
  formatVersion: z.literal(1),
  exportedAt: z.string().min(1),
  notes: z.array(ExportNoteSchema).max(100_000),
  tasks: z.array(ExportTaskSchema).max(100_000),
  settings: z.record(z.string(), z.unknown()),
})
