import type { JSX } from 'react'
import {
  CheckSquare,
  FileText,
  LayoutDashboard,
  Settings as SettingsIcon,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react'
import type { ViewId } from '@renderer/lib/navigation'

interface NavItem {
  id: ViewId
  label: string
  icon: JSX.Element
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Accueil', icon: <LayoutDashboard size={18} aria-hidden="true" /> },
  { id: 'notes', label: 'Notes', icon: <FileText size={18} aria-hidden="true" /> },
  { id: 'tasks', label: 'Tâches', icon: <CheckSquare size={18} aria-hidden="true" /> },
  { id: 'tools', label: 'Outils texte', icon: <Wrench size={18} aria-hidden="true" /> },
  { id: 'assistant', label: 'Assistant IA', icon: <Sparkles size={18} aria-hidden="true" /> },
  { id: 'settings', label: 'Paramètres', icon: <SettingsIcon size={18} aria-hidden="true" /> },
]

interface SidebarProps {
  current: ViewId
  onNavigate: (view: ViewId) => void
}

export function Sidebar({ current, onNavigate }: SidebarProps): JSX.Element {
  return (
    <aside className="sidebar">
      <div className="sidebar__brand">
        <div className="brand-mark" aria-hidden="true">
          C
        </div>
        <div className="brand-text">
          <span className="brand-name">CODUNK</span>
          <span className="brand-suffix">PRO</span>
        </div>
      </div>

      <nav className="sidebar__nav" aria-label="Navigation principale">
        {NAV_ITEMS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`nav-item${current === item.id ? ' nav-item--active' : ''}`}
            aria-current={current === item.id ? 'page' : undefined}
            onClick={() => onNavigate(item.id)}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </nav>

      <div className="sidebar__footer">
        <ShieldCheck size={16} aria-hidden="true" />
        <div>
          <strong>100 % local</strong>
          <span>Gratuit · Sans compte</span>
        </div>
      </div>
    </aside>
  )
}
