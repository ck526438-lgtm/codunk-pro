import { IPC } from '@shared/ipc-channels'
import { SettingInputSchema } from '@shared/schemas'
import type { AppContext } from '../context'
import { handle, parseInput } from './helpers'

export function registerSettingsHandlers(ctx: AppContext): void {
  handle<Record<string, unknown>>(IPC.settings.getAll, () => ctx.settings.getAll())
  handle<void>(IPC.settings.set, (_event, raw) => {
    const input = parseInput(SettingInputSchema, raw)
    ctx.settings.set(input.key, input.value)
  })
}
