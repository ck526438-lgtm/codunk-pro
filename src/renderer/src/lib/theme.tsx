import { createContext, useCallback, useContext, useEffect, useMemo, useState, type JSX, type ReactNode } from 'react'
import type { ThemeSetting } from '@shared/types'
import { api } from './api'

interface ThemeContextValue {
  setting: ThemeSetting
  resolved: 'light' | 'dark'
  setSetting: (setting: ThemeSetting) => Promise<void>
  ready: boolean
}

const ThemeContext = createContext<ThemeContextValue | null>(null)

function systemPrefersDark(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches
}

function isThemeSetting(value: unknown): value is ThemeSetting {
  return value === 'light' || value === 'dark' || value === 'system'
}

export function ThemeProvider({ children }: { children: ReactNode }): JSX.Element {
  const [setting, setSettingState] = useState<ThemeSetting>('system')
  const [systemDark, setSystemDark] = useState<boolean>(systemPrefersDark)
  const [ready, setReady] = useState(false)

  // Charge le thème enregistré au démarrage.
  useEffect(() => {
    let cancelled = false
    api.settings
      .getAll()
      .then((settings) => {
        if (cancelled) return
        if (isThemeSetting(settings['theme'])) setSettingState(settings['theme'])
      })
      .catch(() => {
        // Thème par défaut (« système ») si la lecture échoue.
      })
      .finally(() => {
        if (!cancelled) setReady(true)
      })
    return () => {
      cancelled = true
    }
  }, [])

  // Suit les changements de thème du système.
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const listener = (event: MediaQueryListEvent): void => setSystemDark(event.matches)
    media.addEventListener('change', listener)
    return () => media.removeEventListener('change', listener)
  }, [])

  const resolved: 'light' | 'dark' = setting === 'system' ? (systemDark ? 'dark' : 'light') : setting

  useEffect(() => {
    document.documentElement.dataset['theme'] = resolved
  }, [resolved])

  const setSetting = useCallback(async (next: ThemeSetting): Promise<void> => {
    let previous: ThemeSetting = 'system'
    setSettingState((current) => {
      previous = current
      return next
    })
    document.documentElement.dataset['theme'] =
      next === 'system' ? (systemPrefersDark() ? 'dark' : 'light') : next
    try {
      await api.settings.set({ key: 'theme', value: next })
    } catch (error) {
      setSettingState(previous)
      throw error
    }
  }, [])

  const value = useMemo<ThemeContextValue>(
    () => ({ setting, resolved, setSetting, ready }),
    [setting, resolved, setSetting, ready],
  )

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext)
  if (!context) throw new Error('useTheme doit être utilisé à l’intérieur de ThemeProvider.')
  return context
}
