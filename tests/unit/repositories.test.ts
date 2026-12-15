import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDatabase, type Db } from '@main/db/connection'
import { createNotesRepo, buildFtsQuery, type NotesRepo } from '@main/db/repositories/notes.repo'
import { createTasksRepo, type TasksRepo } from '@main/db/repositories/tasks.repo'
import { createSettingsRepo, type SettingsRepo } from '@main/db/repositories/settings.repo'
import { buildExportPayload, importPayload, parseExportJson } from '@main/services/backup.service'
import { AppError } from '@shared/errors'

let db: Db
let notes: NotesRepo
let tasks: TasksRepo
let settings: SettingsRepo

beforeEach(() => {
  db = openDatabase(':memory:')
  notes = createNotesRepo(db)
  tasks = createTasksRepo(db)
  settings = createSettingsRepo(db)
})

afterEach(() => {
  db.close()
})

describe('buildFtsQuery', () => {
  it('transforme chaque mot en préfixe entre guillemets', () => {
    expect(buildFtsQuery('bonjour monde')).toBe('"bonjour"* "monde"*')
  })

  it('neutralise les opérateurs FTS et la ponctuation', () => {
    expect(buildFtsQuery('OR (test) "x" -_y')).toBe('"OR"* "test"* "x"* "-_y"*')
  })

  it('renvoie une chaîne vide si aucun jeton exploitable', () => {
    expect(buildFtsQuery('   !!! ???   ')).toBe('')
  })
})

describe('NotesRepo', () => {
  it('crée, lit, modifie et liste des notes', () => {
    const created = notes.create({ title: '  Idées projet  ', content: 'Première ligne', tags: ['travail', 'travail', '  perso '] })
    expect(created.id).toMatch(/^[0-9a-f-]{36}$/)
    expect(created.title).toBe('Idées projet')
    expect(created.tags).toEqual(['travail', 'perso'])
    expect(created.pinned).toBe(false)
    expect(created.deletedAt).toBeNull()

    const updated = notes.update(created.id, { content: 'Contenu modifié', pinned: true })
    expect(updated.content).toBe('Contenu modifié')
    expect(updated.pinned).toBe(true)

    const list = notes.list()
    expect(list).toHaveLength(1)
    expect(list[0]?.id).toBe(created.id)
  })

  it('utilise un titre par défaut si le titre est vide', () => {
    const note = notes.create({ title: '', content: '', tags: [] })
    expect(note.title).toBe('Note sans titre')
  })

  it('trie les notes épinglées en premier puis les plus récentes', () => {
    const first = notes.create({ title: 'Première', content: '', tags: [] })
    const second = notes.create({ title: 'Seconde', content: '', tags: [] })
    notes.update(first.id, { pinned: true })
    const list = notes.list()
    expect(list.map((note) => note.id)).toEqual([first.id, second.id])
  })

  it('recherche via FTS sans sensibilité aux accents', () => {
    notes.create({ title: "Vacances d'été à Paris", content: 'Réserver le train', tags: ['voyage'] })
    notes.create({ title: 'Recette crêpes', content: 'Farine, lait, œufs', tags: ['cuisine'] })

    const summer = notes.list({ query: 'ete' })
    expect(summer).toHaveLength(1)
    expect(summer[0]?.title).toBe("Vacances d'été à Paris")

    const prefix = notes.list({ query: 'reserv' })
    expect(prefix).toHaveLength(1)

    const crepes = notes.list({ query: 'CREPES' })
    expect(crepes).toHaveLength(1)
    expect(crepes[0]?.tags).toEqual(['cuisine'])
  })

  it('filtre par tag et combine recherche + tag', () => {
    notes.create({ title: 'Note A', content: 'alpha', tags: ['travail'] })
    notes.create({ title: 'Note B', content: 'alpha', tags: ['perso'] })
    expect(notes.list({ tag: 'travail' })).toHaveLength(1)
    expect(notes.list({ query: 'alpha', tag: 'perso' })).toHaveLength(1)
    expect(notes.list({ query: 'alpha', tag: 'inconnu' })).toHaveLength(0)
  })

  it('met à la corbeille, restaure puis purge définitivement', () => {
    const note = notes.create({ title: 'À supprimer', content: 'x', tags: [] })
    notes.softDelete(note.id)
    expect(notes.list()).toHaveLength(0)
    const trashed = notes.list({ trashed: true })
    expect(trashed).toHaveLength(1)
    expect(trashed[0]?.deletedAt).not.toBeNull()
    // Recherche en corbeille : filtre texte simple.
    expect(notes.list({ trashed: true, query: 'supprimer' })).toHaveLength(1)

    const restored = notes.restore(note.id)
    expect(restored.deletedAt).toBeNull()
    expect(notes.list()).toHaveLength(1)

    notes.softDelete(note.id)
    expect(notes.purgeTrash()).toBe(1)
    expect(notes.get(note.id)).toBeNull()
  })

  it('lève une AppError NOT_FOUND pour une note inconnue', () => {
    expect(notes.get('inconnu')).toBeNull()
    expect(() => notes.update('inconnu', { title: 'x' })).toThrowError(AppError)
    expect(() => notes.purge('inconnu')).toThrowError(/introuvable/i)
  })
})

describe('TasksRepo', () => {
  it('crée une tâche avec les valeurs par défaut', () => {
    const task = tasks.create({ title: '  Payer les impôts ', description: '', priority: 'high', dueDate: '2026-12-31' })
    expect(task.title).toBe('Payer les impôts')
    expect(task.status).toBe('todo')
    expect(task.completedAt).toBeNull()
  })

  it('renseigne completedAt au passage à « done » puis l’efface', () => {
    const task = tasks.create({ title: 'Tâche', description: '', priority: 'medium', dueDate: null })
    const done = tasks.update(task.id, { status: 'done' })
    expect(done.status).toBe('done')
    expect(done.completedAt).not.toBeNull()
    const reopened = tasks.update(task.id, { status: 'doing' })
    expect(reopened.completedAt).toBeNull()
  })

  it('trie les tâches terminées en dernier et par échéance', () => {
    const late = tasks.create({ title: 'Sans échéance', description: '', priority: 'low', dueDate: null })
    const soon = tasks.create({ title: 'Bientôt', description: '', priority: 'low', dueDate: '2026-12-20' })
    const later = tasks.create({ title: 'Plus tard', description: '', priority: 'low', dueDate: '2027-01-10' })
    const finished = tasks.create({ title: 'Finie', description: '', priority: 'low', dueDate: '2026-12-01' })
    tasks.update(finished.id, { status: 'done' })
    const ids = tasks.list().map((item) => item.id)
    expect(ids).toEqual([soon.id, later.id, late.id, finished.id])
  })

  it('supprime une tâche et lève NOT_FOUND sinon', () => {
    const task = tasks.create({ title: 'Tâche', description: '', priority: 'medium', dueDate: null })
    tasks.remove(task.id)
    expect(tasks.get(task.id)).toBeNull()
    expect(() => tasks.remove(task.id)).toThrowError(/introuvable/i)
  })
})

describe('SettingsRepo', () => {
  it('renvoie des valeurs par défaut puis les valeurs enregistrées', () => {
    expect(settings.getTheme()).toBe('system')
    expect(settings.getAiSettings()).toEqual({ provider: 'none', baseUrl: '', model: '' })

    settings.set('theme', 'dark')
    settings.set('ai.provider', 'ollama')
    settings.set('ai.baseUrl', 'http://127.0.0.1:11434')
    settings.set('ai.model', 'llama3.2')

    expect(settings.getTheme()).toBe('dark')
    expect(settings.getAiSettings()).toEqual({
      provider: 'ollama',
      baseUrl: 'http://127.0.0.1:11434',
      model: 'llama3.2',
    })
    expect(settings.getAll()).toMatchObject({ theme: 'dark', 'ai.provider': 'ollama' })
  })

  it('ignore des valeurs corrompues en base', () => {
    settings.set('theme', 'valeur-invalide')
    settings.set('ai.provider', 42)
    expect(settings.getTheme()).toBe('system')
    expect(settings.getAiSettings().provider).toBe('none')
  })
})

describe('Export / import', () => {
  it('exporte puis réimporte notes, tâches et paramètres connus', () => {
    const note = notes.create({ title: 'Sauvegarde', content: 'Contenu important', tags: ['test'] })
    const task = tasks.create({ title: 'Vérifier', description: 'détail', priority: 'high', dueDate: '2026-12-31' })
    settings.set('theme', 'dark')
    // Clé inconnue injectée directement en base : elle ne doit pas être réimportée.
    db.prepare('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)').run(
      'cle.inconnue',
      JSON.stringify('ignoree'),
      new Date().toISOString(),
    )

    const payload = buildExportPayload({ notes, tasks, settings })
    const raw = JSON.stringify(payload)
    const parsed = parseExportJson(raw)

    // Nouvelle base vierge pour vérifier l'import complet.
    const fresh = openDatabase(':memory:')
    try {
      const freshNotes = createNotesRepo(fresh)
      const freshTasks = createTasksRepo(fresh)
      const freshSettings = createSettingsRepo(fresh)
      freshNotes.create({ title: 'À écraser', content: '', tags: [] })

      const result = importPayload(fresh, freshSettings, parsed)
      expect(result).toMatchObject({ imported: true, notes: 1, tasks: 1 })

      const importedNotes = freshNotes.list()
      expect(importedNotes).toHaveLength(1)
      expect(importedNotes[0]?.id).toBe(note.id)
      expect(importedNotes[0]?.tags).toEqual(['test'])

      const importedTasks = freshTasks.list()
      expect(importedTasks).toHaveLength(1)
      expect(importedTasks[0]?.id).toBe(task.id)
      expect(importedTasks[0]?.priority).toBe('high')

      expect(freshSettings.getTheme()).toBe('dark')
      expect(freshSettings.getAll()).not.toHaveProperty('cle.inconnue')
    } finally {
      fresh.close()
    }
  })

  it('refuse un fichier non JSON ou mal formé avec un message français', () => {
    expect(() => parseExportJson('pas du json')).toThrowError(/JSON valide/)
    expect(() => parseExportJson('{"formatVersion":99}')).toThrowError(/invalide/i)
  })
})
