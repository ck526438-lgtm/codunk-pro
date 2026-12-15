import { IPC } from '@shared/ipc-channels'
import { AiChatInputSchema, ApiKeySchema, IdSchema } from '@shared/schemas'
import type { AiChunkEvent, AiConfigPublic, AiTestResult } from '@shared/types'
import type { AppContext } from '../context'
import {
  defaultBaseUrl,
  defaultModel,
  resolveRuntimeConfig,
  streamChat,
  testConnection,
} from '../services/ai.service'
import { handle, parseInput } from './helpers'

export function registerAiHandlers(ctx: AppContext): void {
  const activeRequests = new Map<string, AbortController>()

  function publicConfig(): AiConfigPublic {
    const stored = ctx.settings.getAiSettings()
    return {
      provider: stored.provider,
      baseUrl: stored.baseUrl.trim() || defaultBaseUrl(stored.provider),
      model: stored.model.trim() || defaultModel(stored.provider),
      hasApiKey: ctx.secrets.hasApiKey(),
    }
  }

  handle<AiConfigPublic>(IPC.ai.getConfig, () => publicConfig())

  handle<AiConfigPublic>(IPC.ai.setApiKey, (_event, raw) => {
    const key = parseInput(ApiKeySchema, raw)
    ctx.secrets.setApiKey(key)
    return publicConfig()
  })

  handle<AiConfigPublic>(IPC.ai.clearApiKey, () => {
    ctx.secrets.clearApiKey()
    return publicConfig()
  })

  handle<AiTestResult>(IPC.ai.testConnection, () =>
    testConnection({
      stored: ctx.settings.getAiSettings(),
      apiKey: ctx.secrets.getApiKey(),
    }),
  )

  handle<string>(IPC.ai.chat, async (event, raw) => {
    const input = parseInput(AiChatInputSchema, raw)
    const config = resolveRuntimeConfig(ctx.settings.getAiSettings())
    const controller = new AbortController()
    activeRequests.set(input.requestId, controller)
    try {
      const apiKey = config.provider === 'openai-compatible' ? ctx.secrets.getApiKey() : null
      return await streamChat({
        config,
        apiKey,
        messages: input.messages,
        signal: controller.signal,
        onDelta: (delta) => {
          if (event.sender.isDestroyed()) return
          const chunk: AiChunkEvent = { requestId: input.requestId, delta }
          event.sender.send(IPC.ai.chunk, chunk)
        },
      })
    } finally {
      activeRequests.delete(input.requestId)
    }
  })

  handle<void>(IPC.ai.cancel, (_event, raw) => {
    const requestId = parseInput(IdSchema, raw)
    activeRequests.get(requestId)?.abort()
  })
}
