import { useCallback, useEffect, useRef, useState, type JSX } from 'react'
import { AlertTriangle, FileText, Pin, Plus, RefreshCw, Search, Trash2 } from 'lucide-react'
import { errorMessage } from '@shared/errors'
import type { Note } from '@shared/types'
import { api } from '@renderer/lib/api'
import { excerpt, formatRelative } from '@renderer/lib/format'
import { Button } from '@renderer/components/ui/Button'
import { EmptyState } from '@renderer/components/ui/EmptyState'
import { ConfirmDialog } from '@renderer/components/ui/Modal'
import { Spinner } from '@renderer/components/ui/Spinner'
import { useToast } from '@renderer/components/ui/Toast'
import { NoteEditor } from './NoteEditor'

interface NotesViewProps {
  createSignal: number
  focusNoteId: string | null
  onFocusConsumed: () => void
}

const SEARCH_DEBOUNCE_MS = 250

export function NotesView({ createSignal, focusNoteId, onFocusConsumed }: NotesViewProps): JSX.Element {
  const { toast } = useToast()
  const [notes, setNotes] = useState<Note[]>([])
  const [loading, setLoading] = useState(true)
  const [listError, setListError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [tagFilter, setTagFilter] = useState<string | null>(null)
  const [tags, setTags] = useState<string[]>([])
  const [showTrash, setShowTrash] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [purgeTarget, setPurgeTarget] = useState<Note | null>(null)
  const [emptyTrashOpen, setEmptyTrashOpen] = useState(false)
  const [busy, setBusy] = useState(false)

  const requestSeq = useRef(0)
  const loadedOnce = useRef(false)

  // Recherche différée pour ne pas interroger la base à chaque frappe.
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search), SEARCH_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [search])

  const loadNotes = useCallback(async (): Promise<void> => {
    const seq = ++requestSeq.current
    setListError(null)
    if (!loadedOnce.current) setLoading(true)
    try {
      const result = await api.notes.list({
        query: debouncedSearch || undefined,
        tag: tagFilter ?? undefined,
        trashed: showTrash,
      })
      if (seq !== requestSeq.current) return
      loadedOnce.current = true
      setNotes(result)
      setSelectedId((current) => (current && result.some((note) => note.id === current) ? current : null))
    } catch (error) {
      if (seq !== requestSeq.current) return
      setListError(errorMessage(error))
    } finally {
      if (seq === requestSeq.current) setLoading(false)
    }
  }, [debouncedSearch, tagFilter, showTrash])

  useEffect(() => {
    void loadNotes()
  }, [loadNotes])

  const refreshTags = useCallback(async (): Promise<void> => {
    try {
      const active = await api.notes.list({})
      const unique = new Set<string>()
      for (const note of active) for (const tag of note.tags) unique.add(tag)
      setTags(Array.from(unique).sort((a, b) => a.localeCompare(b, 'fr')))
    } catch {
      // Les tags affichés restent ceux déjà connus.
    }
  }, [])

  useEffect(() => {
    void refreshTags()
  }, [refreshTags])

  const createNote = useCallback(async (): Promise<void> => {
    try {
      const created = await api.notes.create({ title: '', content: '', tags: [] })
      setShowTrash(false)
      setSearch('')
      setTagFilter(null)
      setNotes((list) => [created, ...list.filter((note) => note.id !== created.id)])
      setSelectedId(created.id)
      void refreshTags()
    } catch (error) {
      toast(errorMessage(error), 'error')
    }
  }, [refreshTags, toast])

  const createNoteRef = useRef(createNote)
  createNoteRef.current = createNote

  // Demande de création depuis une autre vue (ex. « Nouvelle note » sur l'accueil).
  useEffect(() => {
    if (createSignal > 0) void createNoteRef.current()
  }, [createSignal])

  // Navigation ciblée depuis l'accueil vers une note précise.
  useEffect(() => {
    if (!focusNoteId) return
    setShowTrash(false)
    setSearch('')
    setTagFilter(null)
    setSelectedId(focusNoteId)
    onFocusConsumed()
  }, [focusNoteId, onFocusConsumed])

  const selectedNote = notes.find((note) => note.id === selectedId) ?? null

  const handleSaved = useCallback(
    (updated: Note): void => {
      setNotes((list) => list.map((note) => (note.id === updated.id ? updated : note)))
      void refreshTags()
    },
    [refreshTags],
  )

  const handleSoftDelete = useCallback(
    (note: Note): void => {
      api.notes
        .softDelete(note.id)
        .then(() => {
          setNotes((list) => list.filter((item) => item.id !== note.id))
          setSelectedId(null)
          toast('Note déplacée dans la corbeille.', 'success')
          void refreshTags()
        })
        .catch((error: unknown) => toast(errorMessage(error), 'error'))
    },
    [refreshTags, toast],
  )

  const handleRestore = useCallback(
    (note: Note): void => {
      api.notes
        .restore(note.id)
        .then(() => {
          setNotes((list) => list.filter((item) => item.id !== note.id))
          setSelectedId(null)
          toast('Note restaurée.', 'success')
          void refreshTags()
        })
        .catch((error: unknown) => toast(errorMessage(error), 'error'))
    },
    [refreshTags, toast],
  )

  const confirmPurge = useCallback((): void => {
    if (!purgeTarget) return
    const target = purgeTarget
    setBusy(true)
    api.notes
      .purge(target.id)
      .then(() => {
        setNotes((list) => list.filter((item) => item.id !== target.id))
        setSelectedId((current) => (current === target.id ? null : current))
        toast('Note supprimée définitivement.', 'success')
      })
      .catch((error: unknown) => toast(errorMessage(error), 'error'))
      .finally(() => {
        setBusy(false)
        setPurgeTarget(null)
      })
  }, [purgeTarget, toast])

  const confirmEmptyTrash = useCallback((): void => {
    setBusy(true)
    api.notes
      .purgeTrash()
      .then((count) => {
        setNotes([])
        setSelectedId(null)
        toast(`${count} note(s) supprimée(s) définitivement.`, 'success')
      })
      .catch((error: unknown) => toast(errorMessage(error), 'error'))
      .finally(() => {
        setBusy(false)
        setEmptyTrashOpen(false)
      })
  }, [toast])

  const toggleTrash = (next: boolean): void => {
    setShowTrash(next)
    setSelectedId(null)
  }

  return (
    <div className="notes-layout">
      <aside className="card notes-panel" aria-label="Liste des notes">
        <div className="notes-panel__toolbar">
          <div className="search-box">
            <Search size={16} aria-hidden="true" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Rechercher une note…"
              aria-label="Rechercher une note"
              type="search"
            />
          </div>
          <Button variant="primary" icon={<Plus size={16} aria-hidden="true" />} onClick={() => void createNote()}>
            Nouvelle note
          </Button>
        </div>

        <div className="notes-panel__filters">
          <button
            type="button"
            className={`chip${!showTrash ? ' chip--active' : ''}`}
            aria-pressed={!showTrash}
            onClick={() => toggleTrash(false)}
          >
            Notes
          </button>
          <button
            type="button"
            className={`chip${showTrash ? ' chip--active' : ''}`}
            aria-pressed={showTrash}
            onClick={() => toggleTrash(true)}
          >
            Corbeille
          </button>
          {showTrash && notes.length > 0 ? (
            <Button
              size="sm"
              variant="ghost"
              icon={<Trash2 size={14} aria-hidden="true" />}
              onClick={() => setEmptyTrashOpen(true)}
            >
              Vider la corbeille
            </Button>
          ) : null}
        </div>

        {!showTrash && tags.length > 0 ? (
          <div className="tag-filter" role="group" aria-label="Filtrer par tag">
            <button
              type="button"
              className={`chip${tagFilter === null ? ' chip--active' : ''}`}
              aria-pressed={tagFilter === null}
              onClick={() => setTagFilter(null)}
            >
              Toutes
            </button>
            {tags.map((tag) => (
              <button
                key={tag}
                type="button"
                className={`chip${tagFilter === tag ? ' chip--active' : ''}`}
                aria-pressed={tagFilter === tag}
                onClick={() => setTagFilter(tagFilter === tag ? null : tag)}
              >
                #{tag}
              </button>
            ))}
          </div>
        ) : null}

        <div className="notes-panel__list">
          {loading ? (
            <Spinner label="Chargement des notes…" />
          ) : listError ? (
            <div className="error-box" role="alert">
              <AlertTriangle size={18} aria-hidden="true" />
              <p>{listError}</p>
              <Button size="sm" icon={<RefreshCw size={14} aria-hidden="true" />} onClick={() => void loadNotes()}>
                Réessayer
              </Button>
            </div>
          ) : notes.length === 0 ? (
            <p className="muted-hint">
              {showTrash
                ? 'La corbeille est vide.'
                : debouncedSearch || tagFilter
                  ? 'Aucune note ne correspond à votre recherche.'
                  : 'Aucune note pour le moment. Créez votre première note.'}
            </p>
          ) : (
            <ul className="note-list">
              {notes.map((note) => (
                <li key={note.id}>
                  <button
                    type="button"
                    className={`note-item${selectedId === note.id ? ' note-item--active' : ''}`}
                    aria-current={selectedId === note.id ? 'true' : undefined}
                    onClick={() => setSelectedId(note.id)}
                  >
                    <span className="note-item__title">
                      {note.pinned ? <Pin size={13} aria-label="Note épinglée" /> : null}
                      <span className="note-item__title-text">{note.title}</span>
                    </span>
                    <span className="note-item__excerpt">{excerpt(note.content) || 'Note vide'}</span>
                    <span className="note-item__meta">
                      {showTrash && note.deletedAt
                        ? `Supprimée ${formatRelative(note.deletedAt)}`
                        : formatRelative(note.updatedAt)}
                      {note.tags.length > 0 ? ` · ${note.tags.map((tag) => `#${tag}`).join(' ')}` : ''}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </aside>

      <section className="card notes-editor" aria-label="Éditeur de note">
        {selectedNote ? (
          <NoteEditor
            key={selectedNote.id}
            note={selectedNote}
            trashed={showTrash}
            onSaved={handleSaved}
            onSoftDelete={handleSoftDelete}
            onRestore={handleRestore}
            onPurge={(note) => setPurgeTarget(note)}
          />
        ) : (
          <EmptyState
            icon={<FileText size={28} aria-hidden="true" />}
            title={showTrash ? 'Corbeille' : 'Aucune note sélectionnée'}
            description={
              showTrash
                ? 'Sélectionnez une note supprimée pour la restaurer ou la supprimer définitivement.'
                : 'Sélectionnez une note dans la liste ou créez-en une nouvelle pour commencer à écrire.'
            }
            action={
              !showTrash ? (
                <Button
                  variant="primary"
                  icon={<Plus size={16} aria-hidden="true" />}
                  onClick={() => void createNote()}
                >
                  Nouvelle note
                </Button>
              ) : undefined
            }
          />
        )}
      </section>

      <ConfirmDialog
        open={purgeTarget !== null}
        title="Supprimer définitivement cette note ?"
        description={`« ${purgeTarget?.title ?? ''} » sera effacée de façon irréversible.`}
        confirmLabel="Supprimer définitivement"
        danger
        busy={busy}
        onConfirm={confirmPurge}
        onCancel={() => setPurgeTarget(null)}
      />
      <ConfirmDialog
        open={emptyTrashOpen}
        title="Vider la corbeille ?"
        description="Toutes les notes de la corbeille seront supprimées définitivement. Cette action est irréversible."
        confirmLabel="Vider la corbeille"
        danger
        busy={busy}
        onConfirm={confirmEmptyTrash}
        onCancel={() => setEmptyTrashOpen(false)}
      />
    </div>
  )
}
