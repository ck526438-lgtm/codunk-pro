import { useCallback, useEffect, useState, type FormEvent, type JSX } from 'react'
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckSquare,
  Clock,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react'
import { errorMessage } from '@shared/errors'
import type { Task, TaskPriority, TaskStatus, TaskUpdateInput } from '@shared/types'
import { api } from '@renderer/lib/api'
import { describeDueDate, isOverdue } from '@renderer/lib/format'
import { Button } from '@renderer/components/ui/Button'
import { EmptyState } from '@renderer/components/ui/EmptyState'
import { Modal } from '@renderer/components/ui/Modal'
import { Spinner } from '@renderer/components/ui/Spinner'
import { useToast } from '@renderer/components/ui/Toast'

const STATUS_LABEL: Record<TaskStatus, string> = {
  todo: 'À faire',
  doing: 'En cours',
  done: 'Terminée',
}

const PRIORITY_LABEL: Record<TaskPriority, string> = {
  low: 'Basse',
  medium: 'Moyenne',
  high: 'Haute',
}

const STATUSES: TaskStatus[] = ['todo', 'doing', 'done']
const PRIORITIES: TaskPriority[] = ['low', 'medium', 'high']

interface EditForm {
  title: string
  description: string
  status: TaskStatus
  priority: TaskPriority
  dueDate: string
}

export function TasksView(): JSX.Element {
  const { toast } = useToast()
  const [tasks, setTasks] = useState<Task[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [filterStatus, setFilterStatus] = useState<'all' | TaskStatus>('all')
  const [filterPriority, setFilterPriority] = useState<'all' | TaskPriority>('all')

  const [title, setTitle] = useState('')
  const [priority, setPriority] = useState<TaskPriority>('medium')
  const [dueDate, setDueDate] = useState('')
  const [creating, setCreating] = useState(false)

  const [editTarget, setEditTarget] = useState<Task | null>(null)
  const [editForm, setEditForm] = useState<EditForm | null>(null)
  const [savingEdit, setSavingEdit] = useState(false)

  const loadTasks = useCallback(async (): Promise<void> => {
    setError(null)
    try {
      const result = await api.tasks.list()
      setTasks(result)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadTasks()
  }, [loadTasks])

  const handleCreate = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    const trimmed = title.trim()
    if (!trimmed) {
      toast('Saisissez un titre pour la tâche.', 'warning')
      return
    }
    setCreating(true)
    try {
      await api.tasks.create({ title: trimmed, description: '', priority, dueDate: dueDate || null })
      setTitle('')
      setPriority('medium')
      setDueDate('')
      await loadTasks()
      toast('Tâche ajoutée.', 'success')
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setCreating(false)
    }
  }

  const updateTask = useCallback(
    async (id: string, input: TaskUpdateInput): Promise<void> => {
      try {
        await api.tasks.update(id, input)
        await loadTasks()
      } catch (err) {
        toast(errorMessage(err), 'error')
      }
    },
    [loadTasks, toast],
  )

  const handleToggleDone = (task: Task): void => {
    const nextStatus: TaskStatus = task.status === 'done' ? 'todo' : 'done'
    void updateTask(task.id, { status: nextStatus })
  }

  const handleDelete = async (task: Task): Promise<void> => {
    try {
      await api.tasks.remove(task.id)
      await loadTasks()
      toast('Tâche supprimée.', 'success')
    } catch (err) {
      toast(errorMessage(err), 'error')
    }
  }

  const openEdit = (task: Task): void => {
    setEditTarget(task)
    setEditForm({
      title: task.title,
      description: task.description,
      status: task.status,
      priority: task.priority,
      dueDate: task.dueDate ?? '',
    })
  }

  const closeEdit = (): void => {
    if (savingEdit) return
    setEditTarget(null)
    setEditForm(null)
  }

  const handleSaveEdit = async (): Promise<void> => {
    if (!editTarget || !editForm) return
    const trimmed = editForm.title.trim()
    if (!trimmed) {
      toast('Le titre de la tâche est obligatoire.', 'warning')
      return
    }
    setSavingEdit(true)
    try {
      await api.tasks.update(editTarget.id, {
        title: trimmed,
        description: editForm.description,
        status: editForm.status,
        priority: editForm.priority,
        dueDate: editForm.dueDate || null,
      })
      await loadTasks()
      toast('Tâche mise à jour.', 'success')
      setEditTarget(null)
      setEditForm(null)
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setSavingEdit(false)
    }
  }

  const visibleTasks = tasks.filter(
    (task) =>
      (filterStatus === 'all' || task.status === filterStatus) &&
      (filterPriority === 'all' || task.priority === filterPriority),
  )

  const counts = {
    todo: tasks.filter((task) => task.status === 'todo').length,
    doing: tasks.filter((task) => task.status === 'doing').length,
    done: tasks.filter((task) => task.status === 'done').length,
  }

  return (
    <div className="view-stack">
      <form className="card task-form" onSubmit={(event) => void handleCreate(event)}>
        <input
          className="input task-form__title"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="Ajouter une tâche…"
          aria-label="Titre de la nouvelle tâche"
          maxLength={200}
        />
        <select
          className="select"
          value={priority}
          onChange={(event) => setPriority(event.target.value as TaskPriority)}
          aria-label="Priorité de la nouvelle tâche"
        >
          {PRIORITIES.map((value) => (
            <option key={value} value={value}>
              Priorité : {PRIORITY_LABEL[value].toLowerCase()}
            </option>
          ))}
        </select>
        <input
          className="input"
          type="date"
          value={dueDate}
          onChange={(event) => setDueDate(event.target.value)}
          aria-label="Échéance (facultative)"
        />
        <Button
          type="submit"
          variant="primary"
          icon={<Plus size={16} aria-hidden="true" />}
          loading={creating}
        >
          Ajouter
        </Button>
      </form>

      <div className="tasks-toolbar">
        <div className="tasks-toolbar__filters">
          <div className="segmented" role="group" aria-label="Filtrer par statut">
            {(['all', ...STATUSES] as const).map((value) => (
              <button
                key={value}
                type="button"
                className={`segmented__btn${filterStatus === value ? ' segmented__btn--active' : ''}`}
                aria-pressed={filterStatus === value}
                onClick={() => setFilterStatus(value)}
              >
                {value === 'all' ? 'Toutes' : STATUS_LABEL[value]}
              </button>
            ))}
          </div>
          <select
            className="select select--sm"
            value={filterPriority}
            onChange={(event) => setFilterPriority(event.target.value as 'all' | TaskPriority)}
            aria-label="Filtrer par priorité"
          >
            <option value="all">Toutes priorités</option>
            {PRIORITIES.map((value) => (
              <option key={value} value={value}>
                Priorité {PRIORITY_LABEL[value].toLowerCase()}
              </option>
            ))}
          </select>
        </div>
        <p className="tasks-toolbar__counts" role="status">
          {counts.todo} à faire · {counts.doing} en cours · {counts.done} terminée{counts.done > 1 ? 's' : ''}
        </p>
      </div>

      <section className="card tasks-card" aria-label="Liste des tâches">
        {loading ? (
          <Spinner label="Chargement des tâches…" />
        ) : error ? (
          <div className="error-box" role="alert">
            <AlertTriangle size={18} aria-hidden="true" />
            <p>{error}</p>
            <Button size="sm" icon={<RefreshCw size={14} aria-hidden="true" />} onClick={() => void loadTasks()}>
              Réessayer
            </Button>
          </div>
        ) : visibleTasks.length === 0 ? (
          <EmptyState
            icon={<CheckSquare size={28} aria-hidden="true" />}
            title={tasks.length === 0 ? 'Aucune tâche' : 'Aucune tâche ne correspond aux filtres'}
            description={
              tasks.length === 0
                ? 'Ajoutez votre première tâche grâce au formulaire ci-dessus.'
                : 'Modifiez les filtres de statut ou de priorité pour voir plus de tâches.'
            }
          />
        ) : (
          <ul className="task-list">
            {visibleTasks.map((task) => {
              const overdue = task.dueDate !== null && task.status !== 'done' && isOverdue(task.dueDate)
              return (
                <li key={task.id} className={`task-row${task.status === 'done' ? ' task-row--done' : ''}`}>
                  <button
                    type="button"
                    className={`task-check${task.status === 'done' ? ' task-check--done' : ''}`}
                    aria-pressed={task.status === 'done'}
                    aria-label={
                      task.status === 'done'
                        ? `Marquer « ${task.title} » comme à faire`
                        : `Marquer « ${task.title} » comme terminée`
                    }
                    onClick={() => handleToggleDone(task)}
                  >
                    {task.status === 'done' ? <Check size={14} aria-hidden="true" /> : null}
                  </button>

                  <div className="task-row__main">
                    <div className="task-row__title-line">
                      <span className="task-row__title">{task.title}</span>
                      <span className={`badge badge--priority-${task.priority}`}>
                        {PRIORITY_LABEL[task.priority]}
                      </span>
                      {task.dueDate ? (
                        <span className={`badge ${overdue ? 'badge--danger' : 'badge--muted'}`}>
                          {overdue ? (
                            <Clock size={12} aria-hidden="true" />
                          ) : (
                            <Calendar size={12} aria-hidden="true" />
                          )}
                          {overdue ? `En retard · ${describeDueDate(task.dueDate)}` : describeDueDate(task.dueDate)}
                        </span>
                      ) : null}
                    </div>
                    {task.description ? <p className="task-row__description">{task.description}</p> : null}
                  </div>

                  <div className="task-row__actions">
                    <select
                      className="select select--sm"
                      value={task.status}
                      onChange={(event) =>
                        void updateTask(task.id, { status: event.target.value as TaskStatus })
                      }
                      aria-label={`Statut de « ${task.title} »`}
                    >
                      {STATUSES.map((value) => (
                        <option key={value} value={value}>
                          {STATUS_LABEL[value]}
                        </option>
                      ))}
                    </select>
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={<Pencil size={14} aria-hidden="true" />}
                      aria-label={`Modifier « ${task.title} »`}
                      title="Modifier"
                      onClick={() => openEdit(task)}
                    />
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={<Trash2 size={14} aria-hidden="true" />}
                      aria-label={`Supprimer « ${task.title} »`}
                      title="Supprimer"
                      onClick={() => void handleDelete(task)}
                    />
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <Modal
        open={editTarget !== null && editForm !== null}
        title="Modifier la tâche"
        onClose={closeEdit}
        footer={
          <>
            <Button variant="ghost" onClick={closeEdit} disabled={savingEdit}>
              Annuler
            </Button>
            <Button variant="primary" onClick={() => void handleSaveEdit()} loading={savingEdit}>
              Enregistrer
            </Button>
          </>
        }
      >
        {editForm ? (
          <div className="form-stack">
            <label className="field">
              <span className="field__label">Titre</span>
              <input
                className="input"
                value={editForm.title}
                onChange={(event) => setEditForm({ ...editForm, title: event.target.value })}
                maxLength={200}
              />
            </label>
            <label className="field">
              <span className="field__label">Description</span>
              <textarea
                className="input textarea"
                value={editForm.description}
                onChange={(event) => setEditForm({ ...editForm, description: event.target.value })}
                rows={3}
                maxLength={5000}
              />
            </label>
            <div className="field-row">
              <label className="field">
                <span className="field__label">Statut</span>
                <select
                  className="select"
                  value={editForm.status}
                  onChange={(event) =>
                    setEditForm({ ...editForm, status: event.target.value as TaskStatus })
                  }
                >
                  {STATUSES.map((value) => (
                    <option key={value} value={value}>
                      {STATUS_LABEL[value]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="field__label">Priorité</span>
                <select
                  className="select"
                  value={editForm.priority}
                  onChange={(event) =>
                    setEditForm({ ...editForm, priority: event.target.value as TaskPriority })
                  }
                >
                  {PRIORITIES.map((value) => (
                    <option key={value} value={value}>
                      {PRIORITY_LABEL[value]}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className="field">
              <span className="field__label">Échéance (facultative)</span>
              <input
                className="input"
                type="date"
                value={editForm.dueDate}
                onChange={(event) => setEditForm({ ...editForm, dueDate: event.target.value })}
              />
            </label>
          </div>
        ) : null}
      </Modal>
    </div>
  )
}
