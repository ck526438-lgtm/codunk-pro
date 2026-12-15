import { describe, expect, it } from 'vitest'
import {
  AiChatInputSchema,
  ApiKeySchema,
  ExportPayloadSchema,
  NoteCreateSchema,
  NoteUpdateSchema,
  SettingInputSchema,
  TaskCreateSchema,
  TaskUpdateSchema,
} from '@shared/schemas'

describe('NoteCreateSchema', () => {
  it('applique les valeurs par défaut et nettoie le titre', () => {
    const parsed = NoteCreateSchema.parse({ title: '  Courses  ' })
    expect(parsed).toEqual({ title: 'Courses', content: '', tags: [] })
  })

  it('accepte un objet vide', () => {
    expect(NoteCreateSchema.parse({})).toEqual({ title: 'Note sans titre', content: '', tags: [] })
  })

  it('rejette un titre ou un tag trop long', () => {
    expect(NoteCreateSchema.safeParse({ title: 'x'.repeat(201) }).success).toBe(false)
    expect(NoteCreateSchema.safeParse({ tags: ['x'.repeat(41)] }).success).toBe(false)
    expect(NoteCreateSchema.safeParse({ tags: ['   '] }).success).toBe(false)
    expect(NoteCreateSchema.safeParse({ tags: Array.from({ length: 31 }, (_, i) => `t${i}`) }).success).toBe(false)
  })
})

describe('NoteUpdateSchema', () => {
  it('exige au moins une modification', () => {
    expect(NoteUpdateSchema.safeParse({}).success).toBe(false)
    expect(NoteUpdateSchema.safeParse({ pinned: true }).success).toBe(true)
  })
})

describe('TaskCreateSchema / TaskUpdateSchema', () => {
  it('exige un titre non vide', () => {
    expect(TaskCreateSchema.safeParse({ title: '   ' }).success).toBe(false)
    expect(TaskCreateSchema.parse({ title: 'Appeler le dentiste' })).toEqual({
      title: 'Appeler le dentiste',
      description: '',
      priority: 'medium',
      dueDate: null,
    })
  })

  it('valide le format de date et la priorité', () => {
    expect(TaskCreateSchema.safeParse({ title: 'T', dueDate: '2026-13-40' }).success).toBe(true) // format seul
    expect(TaskCreateSchema.safeParse({ title: 'T', dueDate: '15/12/2026' }).success).toBe(false)
    expect(TaskCreateSchema.safeParse({ title: 'T', priority: 'urgent' }).success).toBe(false)
  })

  it('rejette une mise à jour vide ou un statut inconnu', () => {
    expect(TaskUpdateSchema.safeParse({}).success).toBe(false)
    expect(TaskUpdateSchema.safeParse({ status: 'archived' }).success).toBe(false)
    expect(TaskUpdateSchema.parse({ status: 'done' })).toEqual({ status: 'done' })
  })
})

describe('SettingInputSchema', () => {
  it('accepte les clés connues avec des valeurs valides', () => {
    expect(SettingInputSchema.parse({ key: 'theme', value: 'dark' })).toEqual({ key: 'theme', value: 'dark' })
    expect(SettingInputSchema.parse({ key: 'ai.provider', value: 'ollama' }).key).toBe('ai.provider')
  })

  it('refuse une clé ou une valeur invalide', () => {
    expect(SettingInputSchema.safeParse({ key: 'theme', value: 'neon' }).success).toBe(false)
    expect(SettingInputSchema.safeParse({ key: 'inconnue', value: 'x' }).success).toBe(false)
    expect(SettingInputSchema.safeParse({ key: 'ai.baseUrl', value: 'x'.repeat(501) }).success).toBe(false)
  })
})

describe('ApiKeySchema / AiChatInputSchema', () => {
  it('nettoie la clé API et refuse le vide', () => {
    expect(ApiKeySchema.parse('  sk-test  ')).toBe('sk-test')
    expect(ApiKeySchema.safeParse('   ').success).toBe(false)
    expect(ApiKeySchema.safeParse('x'.repeat(501)).success).toBe(false)
  })

  it('exige un requestId UUID et au moins un message non vide', () => {
    const requestId = '2b9c5c1e-6b0a-4f4e-9a1e-2f4b3c5d6e7f'
    expect(AiChatInputSchema.safeParse({ requestId, messages: [] }).success).toBe(false)
    expect(AiChatInputSchema.safeParse({ requestId: 'abc', messages: [{ role: 'user', content: 'Salut' }] }).success).toBe(false)
    expect(AiChatInputSchema.safeParse({ requestId, messages: [{ role: 'user', content: '' }] }).success).toBe(false)
    expect(AiChatInputSchema.safeParse({ requestId, messages: [{ role: 'user', content: 'Salut' }] }).success).toBe(true)
  })
})

describe('ExportPayloadSchema', () => {
  it('valide un export minimal', () => {
    const payload = { formatVersion: 1, exportedAt: '2026-12-15T10:00:00.000Z', notes: [], tasks: [], settings: {} }
    expect(ExportPayloadSchema.safeParse(payload).success).toBe(true)
  })

  it('refuse une version inconnue ou un statut de tâche invalide', () => {
    const base = { formatVersion: 1, exportedAt: '2026-12-15T10:00:00.000Z', notes: [], tasks: [], settings: {} }
    expect(ExportPayloadSchema.safeParse({ ...base, formatVersion: 2 }).success).toBe(false)
    expect(
      ExportPayloadSchema.safeParse({
        ...base,
        tasks: [
          {
            id: 't1',
            title: 'Tâche',
            description: '',
            status: 'archived',
            priority: 'low',
            dueDate: null,
            createdAt: '2026-12-15T10:00:00.000Z',
            updatedAt: '2026-12-15T10:00:00.000Z',
            completedAt: null,
          },
        ],
      }).success,
    ).toBe(false)
  })
})
