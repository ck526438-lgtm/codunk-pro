import { useCallback, useState, type JSX } from 'react'
import { ErrorBoundary } from '@renderer/components/ErrorBoundary'
import { Sidebar } from '@renderer/components/layout/Sidebar'
import { ThemeToggle } from '@renderer/components/layout/ThemeToggle'
import { ToastProvider } from '@renderer/components/ui/Toast'
import { ThemeProvider } from '@renderer/lib/theme'
import { VIEW_TITLES, type ViewId } from '@renderer/lib/navigation'
import { AssistantView } from '@renderer/features/assistant/AssistantView'
import { DashboardView } from '@renderer/features/dashboard/DashboardView'
import { NotesView } from '@renderer/features/notes/NotesView'
import { SettingsView } from '@renderer/features/settings/SettingsView'
import { TasksView } from '@renderer/features/tasks/TasksView'
import { ToolsView } from '@renderer/features/tools/ToolsView'

export default function App(): JSX.Element {
  const [view, setView] = useState<ViewId>('dashboard')
  const [notesCreateSignal, setNotesCreateSignal] = useState(0)
  const [notesFocusId, setNotesFocusId] = useState<string | null>(null)

  const navigate = useCallback((next: ViewId): void => {
    setView(next)
  }, [])

  const openNewNote = useCallback((): void => {
    setView('notes')
    setNotesCreateSignal((count) => count + 1)
  }, [])

  const openNote = useCallback((noteId: string): void => {
    setView('notes')
    setNotesFocusId(noteId)
  }, [])

  const consumeFocus = useCallback((): void => {
    setNotesFocusId(null)
  }, [])

  return (
    <ThemeProvider>
      <ToastProvider>
        <div className="app-shell">
          <Sidebar current={view} onNavigate={navigate} />
          <div className="app-main">
            <header className="topbar">
              <div className="topbar__titles">
                <p className="topbar__kicker">CODUNK PRO · Espace local</p>
                <h1>{VIEW_TITLES[view]}</h1>
              </div>
              <ThemeToggle />
            </header>
            <main className="content" id="contenu">
              <ErrorBoundary key={view}>
                {view === 'dashboard' ? (
                  <DashboardView onNavigate={navigate} onNewNote={openNewNote} onOpenNote={openNote} />
                ) : null}
                {view === 'notes' ? (
                  <NotesView
                    createSignal={notesCreateSignal}
                    focusNoteId={notesFocusId}
                    onFocusConsumed={consumeFocus}
                  />
                ) : null}
                {view === 'tasks' ? <TasksView /> : null}
                {view === 'tools' ? <ToolsView /> : null}
                {view === 'assistant' ? (
                  <AssistantView onNavigateToSettings={() => navigate('settings')} />
                ) : null}
                {view === 'settings' ? <SettingsView /> : null}
              </ErrorBoundary>
            </main>
          </div>
        </div>
      </ToastProvider>
    </ThemeProvider>
  )
}
