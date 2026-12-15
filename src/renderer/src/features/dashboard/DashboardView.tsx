import { useCallback, useEffect, useState, type JSX } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  CheckSquare,
  Clock,
  FileText,
  Plus,
  RefreshCw,
  Sparkles,
} from 'lucide-react'
import { errorMessage } from '@shared/errors'
import type { Note, Task } from '@shared/types'
import { api } from '@renderer/lib/api'
import { excerpt, formatRelative, isOverdue } from '@renderer/lib/format'
import type { ViewId } from '@renderer/lib/navigation'
import { Button } from '@renderer/components/ui/Button'
import { Spinner } from '@renderer/components/ui/Spinner'

interface DashboardViewProps {
  onNavigate: (view: ViewId) => void
  onNewNote: () => void
  onOpenNote: (noteId: string) => void
}

interface DashboardData {
  notes: Note[]
  tasks: Task[]
}

const RECENT_NOTES_COUNT = 5

export function DashboardView({ onNavigate, onNewNote, onOpenNote }: DashboardViewProps): JSX.Element {
  const [data, setData] = useState<DashboardData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async (): Promise<void> => {
    setLoading(true)
    setError(null)
    try {
      const [notes, tasks] = await Promise.all([api.notes.list({}), api.tasks.list()])
      setData({ notes, tasks })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const notes = data?.notes ?? []
  const tasks = data?.tasks ?? []
  const todoCount = tasks.filter((task) => task.status !== 'done').length
  const doneCount = tasks.filter((task) => task.status === 'done').length
  const overdueCount = tasks.filter(
    (task) => task.status !== 'done' && task.dueDate !== null && isOverdue(task.dueDate),
  ).length
  const recentNotes = notes.slice(0, RECENT_NOTES_COUNT)

  return (
    <div className="view-stack">
      <section className="hero card">
        <div className="hero__text">
          <h2>Bienvenue dans CODUNK PRO</h2>
          <p>
            Votre espace de travail local : notes, tâches et outils réunis au même endroit. Sans compte,
            sans abonnement — vos données restent sur cet appareil.
          </p>
        </div>
        <div className="hero__actions">
          <Button variant="primary" icon={<Plus size={16} aria-hidden="true" />} onClick={onNewNote}>
            Nouvelle note
          </Button>
          <Button icon={<CheckSquare size={16} aria-hidden="true" />} onClick={() => onNavigate('tasks')}>
            Gérer les tâches
          </Button>
          <Button icon={<Sparkles size={16} aria-hidden="true" />} onClick={() => onNavigate('assistant')}>
            Assistant IA
          </Button>
        </div>
      </section>

      {loading ? (
        <div className="card">
          <Spinner label="Chargement du tableau de bord…" />
        </div>
      ) : error ? (
        <div className="card error-box" role="alert">
          <AlertTriangle size={18} aria-hidden="true" />
          <p>{error}</p>
          <Button size="sm" icon={<RefreshCw size={14} aria-hidden="true" />} onClick={() => void load()}>
            Réessayer
          </Button>
        </div>
      ) : (
        <>
          <section className="stat-grid" aria-label="Statistiques">
            <button type="button" className="stat-card card" onClick={() => onNavigate('notes')}>
              <span className="stat-card__icon stat-card__icon--primary">
                <FileText size={20} aria-hidden="true" />
              </span>
              <span className="stat-card__value">{notes.length}</span>
              <span className="stat-card__label">Note{notes.length > 1 ? 's' : ''}</span>
            </button>
            <button type="button" className="stat-card card" onClick={() => onNavigate('tasks')}>
              <span className="stat-card__icon stat-card__icon--warning">
                <Clock size={20} aria-hidden="true" />
              </span>
              <span className="stat-card__value">{todoCount}</span>
              <span className="stat-card__label">Tâche{todoCount > 1 ? 's' : ''} à faire</span>
            </button>
            <button type="button" className="stat-card card" onClick={() => onNavigate('tasks')}>
              <span className="stat-card__icon stat-card__icon--danger">
                <AlertTriangle size={20} aria-hidden="true" />
              </span>
              <span className="stat-card__value">{overdueCount}</span>
              <span className="stat-card__label">En retard</span>
            </button>
            <button type="button" className="stat-card card" onClick={() => onNavigate('tasks')}>
              <span className="stat-card__icon stat-card__icon--success">
                <CheckCircle2 size={20} aria-hidden="true" />
              </span>
              <span className="stat-card__value">{doneCount}</span>
              <span className="stat-card__label">Terminée{doneCount > 1 ? 's' : ''}</span>
            </button>
          </section>

          <section className="card">
            <header className="card__header">
              <h3>Notes récentes</h3>
              <Button size="sm" variant="ghost" onClick={() => onNavigate('notes')}>
                Tout voir
              </Button>
            </header>
            {recentNotes.length === 0 ? (
              <p className="muted-hint">
                Aucune note pour le moment. Créez-en une pour commencer à écrire.
              </p>
            ) : (
              <ul className="recent-list">
                {recentNotes.map((note) => (
                  <li key={note.id}>
                    <button type="button" className="recent-item" onClick={() => onOpenNote(note.id)}>
                      <span className="recent-item__title">{note.title}</span>
                      <span className="recent-item__excerpt">{excerpt(note.content) || 'Note vide'}</span>
                      <span className="recent-item__meta">{formatRelative(note.updatedAt)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  )
}
