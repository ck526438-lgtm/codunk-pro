import type { JSX } from 'react'
import { Monitor, Moon, Sun } from 'lucide-react'
import { errorMessage } from '@shared/errors'
import type { ThemeSetting } from '@shared/types'
import { useTheme } from '@renderer/lib/theme'
import { useToast } from '@renderer/components/ui/Toast'

const NEXT: Record<ThemeSetting, ThemeSetting> = { light: 'dark', dark: 'system', system: 'light' }
const LABEL: Record<ThemeSetting, string> = {
  light: 'Thème clair',
  dark: 'Thème sombre',
  system: 'Thème système',
}

/** Bouton de bascule rapide : clair → sombre → système. */
export function ThemeToggle(): JSX.Element {
  const { setting, setSetting } = useTheme()
  const { toast } = useToast()
  const Icon = setting === 'light' ? Sun : setting === 'dark' ? Moon : Monitor

  const handleClick = (): void => {
    setSetting(NEXT[setting]).catch((error: unknown) => toast(errorMessage(error), 'error'))
  }

  return (
    <button
      type="button"
      className="theme-toggle"
      onClick={handleClick}
      aria-label={`${LABEL[setting]}. Cliquer pour changer de thème.`}
    >
      <Icon size={17} aria-hidden="true" />
      <span>{LABEL[setting]}</span>
    </button>
  )
}
