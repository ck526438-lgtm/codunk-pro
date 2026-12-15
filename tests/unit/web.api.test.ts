// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createWebApi } from '@web/api'
import { AppError } from '@shared/errors'
import type {
  CodunkApi,
  ExportPayload,
  NoteCreateInput,
  SettingInput,
  TaskCreateInput,
} from '@shared/types'

// Les schémas Zod appliquent les valeurs par défaut : on simule des saisies partielles.
function addNote(api: CodunkApi, input: Partial<NoteCreateInput> = {}): ReturnType<CodunkApi['notes']['create']> {
  return api.notes.create(input as unknown as NoteCreateInput)
}

function addTask(api: CodunkApi, input: Partial<TaskCreateInput>): ReturnType<CodunkApi['tasks']['create']> {
  return api.tasks.create(input as unknown as TaskCreateInput)
}

async function expectAppErrorAsync(fn: () => Promise<unknown>, code: string): Promise<void> {
  try {
    await fn()
  } catch (error) {
    expect(error).toBeInstanceOf(AppError)
    expect((error as AppError).code).toBe(code)
    return
  }
  throw new Error(`Une erreur ${code} était attendue.`)
}

describe('API web (localStorage)', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('décrit la plateforme web', async () => {
    const api = createWebApi()
    const info = await api.app.info()
    expect(info.platform).toBe('web')
    expect(info.name).toBe('CODUNK PRO')
    expect(info.license).toBe('MIT')
  })

  it('crée, met à jour, épingle et persiste les notes', async () => {
    const api = createWebApi()
    const note = await addNote(api, {
      title: '  Idées  ',
      content: 'Première idée',
      tags: ['travail', 'travail'],
    })
    expect(note.title).toBe('Idées')
    expect(note.tags).toEqual(['travail'])
    expect(note.pinned).toBe(false)
    expect(note.deletedAt).toBeNull()

    const updated = await api.notes.update(note.id, { content: 'Contenu modifié', pinned: true })
    expect(updated.content).toBe('Contenu modifié')
    expect(updated.pinned).toBe(true)
    expect(updated.updatedAt >= note.updatedAt).toBe(true)

    // Une nouvelle instance relit le même stockage (persistance).
    const reloaded = await createWebApi().notes.get(note.id)
    expect(reloaded?.content).toBe('Contenu modifié')
    expect(reloaded?.pinned).toBe(true)
  })

  it('donne un titre par défaut et valide les entrées', async () => {
    const api = createWebApi()
    const note = await addNote(api)
    expect(note.title).toBe('Note sans titre')
    expect(note.content).toBe('')
    expect(note.tags).toEqual([])

    await expectAppErrorAsync(() => api.notes.update(note.id, {}), 'VALIDATION')
    await expectAppErrorAsync(() => api.notes.update('inconnue', { title: 'x' }), 'NOT_FOUND')
  })

  it('recherche sans tenir compte des accents et filtre par tag', async () => {
    const api = createWebApi()
    const cafe = await addNote(api, { title: 'Idée café', content: 'Acheter des grains', tags: ['courses'] })
    await addNote(api, { title: 'Réunion', content: 'Préparer la présentation', tags: ['travail'] })

    expect((await api.notes.list({ query: 'cafe' })).map((n) => n.id)).toEqual([cafe.id])
    expect((await api.notes.list({ query: 'grains acheter' })).map((n) => n.id)).toEqual([cafe.id])
    expect(await api.notes.list({ tag: 'travail' })).toHaveLength(1)
    expect(await api.notes.list({ query: 'inexistant' })).toEqual([])
  })

  it('trie les notes épinglées en premier', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T10:00:00.000Z'))
    const api = createWebApi()
    const first = await addNote(api, { title: 'Première' })
    vi.setSystemTime(new Date('2026-01-01T11:00:00.000Z'))
    const second = await addNote(api, { title: 'Seconde' })

    expect((await api.notes.list()).map((n) => n.id)).toEqual([second.id, first.id])
    await api.notes.update(first.id, { pinned: true })
    expect((await api.notes.list()).map((n) => n.id)).toEqual([first.id, second.id])
  })

  it('gère la corbeille : suppression douce, restauration, purge', async () => {
    const api = createWebApi()
    const keep = await addNote(api, { title: 'À garder' })
    const trash = await addNote(api, { title: 'À supprimer' })

    await api.notes.softDelete(trash.id)
    expect((await api.notes.list()).map((n) => n.id)).toEqual([keep.id])
    expect((await api.notes.list({ trashed: true })).map((n) => n.id)).toEqual([trash.id])

    const restored = await api.notes.restore(trash.id)
    expect(restored.deletedAt).toBeNull()
    expect(await api.notes.list()).toHaveLength(2)

    await api.notes.softDelete(trash.id)
    expect(await api.notes.purgeTrash()).toBe(1)
    expect(await api.notes.list({ trashed: true })).toEqual([])
    await expectAppErrorAsync(() => api.notes.purge('inconnue'), 'NOT_FOUND')
    expect(await api.notes.list()).toHaveLength(1)
    expect(await createWebApi().notes.get(trash.id)).toBeNull()
  })

  it('gère les tâches : statuts, completedAt et ordre d’affichage', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-02-01T09:00:00.000Z'))
    const api = createWebApi()

    const late = await addTask(api, { title: 'Sans échéance', priority: 'low' })
    const soon = await addTask(api, { title: 'Bientôt', dueDate: '2026-02-03' })
    const later = await addTask(api, { title: 'Plus tard', dueDate: '2026-02-10' })
    const done = await addTask(api, { title: 'Terminée', dueDate: '2026-02-02' })

    expect(late.status).toBe('todo')
    expect(late.priority).toBe('low')
    expect(late.completedAt).toBeNull()

    const completed = await api.tasks.update(done.id, { status: 'done' })
    expect(completed.completedAt).not.toBeNull()

    expect((await api.tasks.list()).map((t) => t.id)).toEqual([soon.id, later.id, late.id, done.id])

    const reopened = await api.tasks.update(done.id, { status: 'doing' })
    expect(reopened.completedAt).toBeNull()
    expect(reopened.status).toBe('doing')

    await api.tasks.remove(late.id)
    expect((await api.tasks.list()).map((t) => t.id)).not.toContain(late.id)
  })

  it('expose une configuration IA publique et stocke la clé séparément', async () => {
    const api = createWebApi()
    expect(await api.ai.getConfig()).toEqual({
      provider: 'none',
      baseUrl: '',
      model: '',
      hasApiKey: false,
    })

    await api.settings.set({ key: 'ai.provider', value: 'ollama' })
    expect(await api.ai.getConfig()).toEqual({
      provider: 'ollama',
      baseUrl: 'http://127.0.0.1:11434',
      model: '',
      hasApiKey: false,
    })

    const withKey = await api.ai.setApiKey('sk-test-1234567890')
    expect(withKey.hasApiKey).toBe(true)
    // La clé n'apparaît jamais dans les paramètres exportables.
    expect(JSON.stringify(await api.settings.getAll())).not.toContain('sk-test')

    const cleared = await api.ai.clearApiKey()
    expect(cleared.hasApiKey).toBe(false)

    await expectAppErrorAsync(
      () => api.settings.set({ key: 'cle.inconnue', value: 'x' } as unknown as SettingInput),
      'VALIDATION',
    )
    await expectAppErrorAsync(
      () => api.settings.set({ key: 'theme', value: 'fluo' } as unknown as SettingInput),
      'VALIDATION',
    )
    await expectAppErrorAsync(() => api.ai.setApiKey(''), 'VALIDATION')
  })

  it('refuse un envoi IA sans fournisseur configuré', async () => {
    const api = createWebApi()
    await expectAppErrorAsync(
      () => api.ai.chat('33333333-3333-4333-8333-333333333333', [{ role: 'user', content: 'Bonjour' }]),
      'AI_NOT_CONFIGURED',
    )
  })

  it('exporte en JSON et réimporte un fichier valide', async () => {
    const api = createWebApi()
    const note = await addNote(api, { title: 'Exportée', content: 'Contenu', tags: ['a'] })
    const task = await addTask(api, { title: 'Tâche exportée', priority: 'high' })
    await api.settings.set({ key: 'theme', value: 'dark' })

    URL.createObjectURL = vi.fn(() => 'blob:codunk-test')
    URL.revokeObjectURL = vi.fn()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)

    const exported = await api.data.exportJson()
    expect(exported.saved).toBe(true)
    expect(exported.filePath).toMatch(/^codunk-export-\d{4}-\d{2}-\d{2}\.json$/)

    const payload: ExportPayload = {
      formatVersion: 1,
      exportedAt: '2026-03-01T10:00:00.000Z',
      notes: [{ ...note, id: '11111111-1111-4111-8111-111111111111', title: 'Importée' }],
      tasks: [{ ...task, id: '22222222-2222-4222-8222-222222222222', title: 'Tâche importée' }],
      settings: { theme: 'light', 'ai.provider': 'ollama' },
    }
    const file = new File([JSON.stringify(payload)], 'sauvegarde.json', { type: 'application/json' })
    vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function (this: HTMLInputElement) {
      Object.defineProperty(this, 'files', { value: [file], configurable: true })
      this.dispatchEvent(new Event('change'))
    })

    const result = await api.data.importJson()
    expect(result.imported).toBe(true)
    expect(result.notes).toBe(1)
    expect(result.tasks).toBe(1)
    expect((await api.notes.list()).map((n) => n.title)).toEqual(['Importée'])
    expect((await api.tasks.list()).map((t) => t.title)).toEqual(['Tâche importée'])
    expect(await api.settings.getAll()).toEqual({ theme: 'light', 'ai.provider': 'ollama' })
  })

  it('rejette un fichier d’import invalide', async () => {
    const api = createWebApi()
    const file = new File(['{"formatVersion": 99}'], 'invalide.json', { type: 'application/json' })
    vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function (this: HTMLInputElement) {
      Object.defineProperty(this, 'files', { value: [file], configurable: true })
      this.dispatchEvent(new Event('change'))
    })

    await expectAppErrorAsync(() => api.data.importJson(), 'IMPORT_INVALID')
  })
})
