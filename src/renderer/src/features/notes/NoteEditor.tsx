import { useCallback, useEffect, useRef, useState, type JSX } from 'react'
import { Eye, Pencil, Pin, RotateCcw, Tag, Trash2 } from 'lucide-react'
import { errorMessage } from '@shared/errors'
import type { Note } from '@shared/types'
import { api } from '@renderer/lib/api'
import { renderMarkdown } from '@renderer/lib/markdown'
import { Button } from '@renderer/components/ui/Button'

interface NoteEditorProps {
  note: Note
  trashed: boolean
  onSaved: (note: Note) => void
  onSoftDelete: (note: Note) => void
  onRestore: (note: Note) => void
  onPurge: (note: Note) => void
}

type SaveState = 'idle' | 'saving' | 'saved' | 'error'

const AUTOSAVE_DELAY_MS = 600

function parseTagsInput(raw: string): string[] {
  const tags = raw
    .split(',')
    .map((tag) => tag.trim().replace(/^#/, ''))
    .filter((tag) => tag.length > 0)
  return Array.from(new Set(tags))
}

/** Éditeur de note avec enregistrement automatique différé et aperçu Markdown assaini. */
export function NoteEditor({
  note,
  trashed,
  onSaved,
  onSoftDelete,
  onRestore,
  onPurge,
}: NoteEditorProps): JSX.Element {
  const [title, setTitle] = useState(note.title === 'Note sans titre' ? '' : note.title)
  const [content, setContent] = useState(note.content)
  const [tagsInput, setTagsInput] = useState(note.tags.join(', '))
  const [pinned, setPinned] = useState(note.pinned)
  const [mode, setMode] = useState<'write' | 'preview'>('write')
  const [saveState, setSaveState] = useState<SaveState>('idle')
  const [saveError, setSaveError] = useState<string | null>(null)

  const baseline = useRef(
    JSON.stringify({ title: note.title, content: note.content, tags: note.tags, pinned: note.pinned }),
  )
  const latest = useRef({ title, content, tagsInput, pinned })
  latest.current = { title, content, tagsInput, pinned }

  const mountedRef = useRef(true)
  const savingRef = useRef(false)
  const dirtyDuringSave = useRef(false)
  const saveTimer = useRef<number | null>(null)
  const onSavedRef = useRef(onSaved)
  onSavedRef.current = onSaved
  const performSaveRef = useRef<() => Promise<void>>(async () => undefined)

  const performSave = useCallback(async (): Promise<void> => {
    if (trashed) return
    if (savingRef.current) {
      dirtyDuringSave.current = true
      return
    }
    const draft = latest.current
    const payload = {
      title: draft.title.trim() || 'Note sans titre',
      content: draft.content,
      tags: parseTagsInput(draft.tagsInput),
      pinned: draft.pinned,
    }
    if (JSON.stringify(payload) === baseline.current) return

    savingRef.current = true
    if (mountedRef.current) {
      setSaveState('saving')
      setSaveError(null)
    }
    try {
      const updated = await api.notes.update(note.id, payload)
      baseline.current = JSON.stringify({
        title: updated.title,
        content: updated.content,
        tags: updated.tags,
        pinned: updated.pinned,
      })
      onSavedRef.current(updated)
      if (mountedRef.current) setSaveState('saved')
    } catch (error) {
      if (mountedRef.current) {
        setSaveState('error')
        setSaveError(errorMessage(error))
      }
    } finally {
      savingRef.current = false
      if (dirtyDuringSave.current) {
        dirtyDuringSave.current = false
        void performSaveRef.current()
      }
    }
  }, [note.id, trashed])

  performSaveRef.current = performSave

  // Enregistrement différé à chaque modification.
  useEffect(() => {
    if (trashed) return
    if (saveTimer.current !== null) window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => {
      saveTimer.current = null
      void performSave()
    }, AUTOSAVE_DELAY_MS)
    return () => {
      if (saveTimer.current !== null) {
        window.clearTimeout(saveTimer.current)
        saveTimer.current = null
      }
    }
  }, [title, content, tagsInput, pinned, trashed, performSave])

  // Dernier enregistrement (flush) lorsque l'éditeur est fermé ou la note change.
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      void performSaveRef.current()
    }
  }, [])

  if (trashed) {
    return (
      <div className="note-editor">
        <div className="trash-banner" role="status">
          <span className="trash-banner__text">
            <Trash2 size={16} aria-hidden="true" /> Cette note est dans la corbeille.
          </span>
          <div className="trash-banner__actions">
            <Button size="sm" icon={<RotateCcw size={14} aria-hidden="true" />} onClick={() => onRestore(note)}>
              Restaurer
            </Button>
            <Button
              size="sm"
              variant="danger"
              icon={<Trash2 size={14} aria-hidden="true" />}
              onClick={() => onPurge(note)}
            >
              Supprimer définitivement
            </Button>
          </div>
        </div>
        <h2 className="note-editor__trash-title">{note.title}</h2>
        <div
          className="markdown-body"
          // HTML assaini par DOMPurify dans renderMarkdown().
          dangerouslySetInnerHTML={{ __html: renderMarkdown(note.content || '_Note vide._') }}
        />
      </div>
    )
  }

  const statusText =
    saveState === 'saving'
      ? 'Enregistrement…'
      : saveState === 'saved'
        ? 'Enregistré'
        : saveState === 'error'
          ? `Échec de l'enregistrement : ${saveError ?? 'erreur inconnue'}`
          : ''

  return (
    <div className="note-editor">
      <input
        className="note-title-input"
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        placeholder="Note sans titre"
        aria-label="Titre de la note"
        maxLength={200}
      />

      <div className="note-editor__meta">
        <div className="note-tags-field">
          <Tag size={14} aria-hidden="true" />
          <input
            value={tagsInput}
            onChange={(event) => setTagsInput(event.target.value)}
            placeholder="Tags séparés par des virgules (ex. travail, idées)"
            aria-label="Tags de la note"
          />
        </div>
        <div className="note-editor__actions">
          <span
            className={`save-status${saveState === 'error' ? ' save-status--error' : ''}`}
            role="status"
            aria-live="polite"
          >
            {statusText}
          </span>
          <Button
            size="sm"
            variant={pinned ? 'primary' : 'ghost'}
            icon={<Pin size={14} aria-hidden="true" />}
            aria-pressed={pinned}
            onClick={() => setPinned((value) => !value)}
          >
            {pinned ? 'Épinglée' : 'Épingler'}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon={<Trash2 size={14} aria-hidden="true" />}
            onClick={() => onSoftDelete(note)}
          >
            Corbeille
          </Button>
        </div>
      </div>

      <div className="segmented" role="tablist" aria-label="Mode d'affichage">
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'write'}
          className={`segmented__btn${mode === 'write' ? ' segmented__btn--active' : ''}`}
          onClick={() => setMode('write')}
        >
          <Pencil size={14} aria-hidden="true" /> Écrire
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'preview'}
          className={`segmented__btn${mode === 'preview' ? ' segmented__btn--active' : ''}`}
          onClick={() => setMode('preview')}
        >
          <Eye size={14} aria-hidden="true" /> Aperçu
        </button>
      </div>

      {mode === 'write' ? (
        <textarea
          className="note-textarea"
          value={content}
          onChange={(event) => setContent(event.target.value)}
          placeholder="Écrivez en Markdown…"
          aria-label="Contenu de la note"
          spellCheck
        />
      ) : (
        <div
          className="markdown-body"
          // HTML assaini par DOMPurify dans renderMarkdown().
          dangerouslySetInnerHTML={{ __html: renderMarkdown(content || '_Note vide._') }}
        />
      )}
    </div>
  )
}
