export type ViewId = 'dashboard' | 'notes' | 'tasks' | 'tools' | 'assistant' | 'settings'

export const VIEW_TITLES: Record<ViewId, string> = {
  dashboard: 'Accueil',
  notes: 'Notes',
  tasks: 'Tâches',
  tools: 'Outils texte',
  assistant: 'Assistant IA',
  settings: 'Paramètres',
}
