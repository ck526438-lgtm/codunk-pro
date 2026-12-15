import { z } from 'zod'
import { AiProviderSchema, ThemeSchema } from '@shared/schemas'
import type { AiProvider, ThemeSetting } from '@shared/types'
import type { Db } from '../connection'

export type SettingKey = 'theme' | 'ai.provider' | 'ai.baseUrl' | 'ai.model'

export const DEFAULT_THEME: ThemeSetting = 'system'
export const DEFAULT_AI_PROVIDER: AiProvider = 'none'

export function createSettingsRepo(db: Db) {
  const getAllStmt = db.prepare('SELECT key, value FROM settings')
  const getStmt = db.prepare('SELECT value FROM settings WHERE key = ?')
  const upsertStmt = db.prepare(
    `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
  )

  function getParsed<T>(key: SettingKey, schema: z.ZodType<T>, fallback: T): T {
    const row = getStmt.get(key) as { value: string } | undefined
    if (!row) return fallback
    try {
      const parsed = schema.safeParse(JSON.parse(row.value))
      return parsed.success ? parsed.data : fallback
    } catch {
      return fallback
    }
  }

  return {
    getAll(): Record<string, unknown> {
      const rows = getAllStmt.all() as Array<{ key: string; value: string }>
      const result: Record<string, unknown> = {}
      for (const row of rows) {
        try {
          result[row.key] = JSON.parse(row.value)
        } catch {
          // Ignore une valeur corrompue plutôt que de faire échouer tout le chargement.
        }
      }
      return result
    },

    set(key: SettingKey, value: unknown): void {
      upsertStmt.run(key, JSON.stringify(value), new Date().toISOString())
    },

    getTheme(): ThemeSetting {
      return getParsed('theme', ThemeSchema, DEFAULT_THEME)
    },

    getAiSettings(): { provider: AiProvider; baseUrl: string; model: string } {
      return {
        provider: getParsed('ai.provider', AiProviderSchema, DEFAULT_AI_PROVIDER),
        baseUrl: getParsed('ai.baseUrl', z.string().max(500), ''),
        model: getParsed('ai.model', z.string().max(200), ''),
      }
    },
  }
}

export type SettingsRepo = ReturnType<typeof createSettingsRepo>
