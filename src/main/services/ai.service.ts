import { AppError, errorMessage } from '@shared/errors'
import type { AiProvider, AiTestResult, ChatMessage } from '@shared/types'

export const DEFAULT_OLLAMA_URL = 'http://127.0.0.1:11434'
export const DEFAULT_OPENAI_URL = 'https://api.openai.com/v1'
export const DEFAULT_OPENAI_MODEL = 'gpt-4o-mini'

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]'])

export interface StoredAiSettings {
  provider: AiProvider
  baseUrl: string
  model: string
}

export interface AiRuntimeConfig {
  provider: Exclude<AiProvider, 'none'>
  baseUrl: string
  model: string
}

export function defaultBaseUrl(provider: AiProvider): string {
  if (provider === 'ollama') return DEFAULT_OLLAMA_URL
  if (provider === 'openai-compatible') return DEFAULT_OPENAI_URL
  return ''
}

export function defaultModel(provider: AiProvider): string {
  return provider === 'openai-compatible' ? DEFAULT_OPENAI_MODEL : ''
}

/**
 * Valide l'adresse d'un fournisseur d'IA : HTTPS obligatoire, HTTP toléré
 * uniquement vers la machine locale (Ollama), aucun identifiant dans l'URL.
 */
export function validateBaseUrl(raw: string): string {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new AppError(
      'AI_INVALID_URL',
      `Adresse du serveur invalide : « ${raw} ». Exemple attendu : ${DEFAULT_OLLAMA_URL}`,
    )
  }
  if (url.username || url.password) {
    throw new AppError('AI_INVALID_URL', "L'adresse ne doit pas contenir d'identifiants (utilisateur ou mot de passe).")
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new AppError('AI_INVALID_URL', "L'adresse doit commencer par https:// (ou http:// pour un serveur local).")
  }
  if (url.protocol === 'http:' && !LOCAL_HOSTS.has(url.hostname)) {
    throw new AppError(
      'AI_INVALID_URL',
      "L'adresse doit utiliser HTTPS. HTTP n'est autorisé que pour un serveur local (Ollama sur 127.0.0.1 ou localhost).",
    )
  }
  if (url.search || url.hash) {
    throw new AppError('AI_INVALID_URL', "L'adresse ne doit pas contenir de paramètres ni de fragment (#).")
  }
  return url.toString().replace(/\/+$/, '')
}

/** Transforme les paramètres stockés en configuration prête à l'emploi (ou lève une erreur claire). */
export function resolveRuntimeConfig(stored: StoredAiSettings): AiRuntimeConfig {
  if (stored.provider === 'none') {
    throw new AppError(
      'AI_NOT_CONFIGURED',
      "Aucun fournisseur d'IA n'est configuré. Choisissez « Ollama (local) » ou « Compatible OpenAI » dans les paramètres.",
    )
  }
  const baseUrl = validateBaseUrl(stored.baseUrl.trim() || defaultBaseUrl(stored.provider))
  const model = stored.model.trim() || defaultModel(stored.provider)
  if (!model) {
    throw new AppError(
      'AI_NOT_CONFIGURED',
      "Indiquez le nom du modèle à utiliser (par exemple « llama3.2 ») dans les paramètres.",
    )
  }
  return { provider: stored.provider, baseUrl, model }
}

function isAbortError(error: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted) return true
  return error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError')
}

function extractErrorMessage(body: string): string {
  try {
    const parsed = JSON.parse(body) as { error?: { message?: unknown } | unknown; message?: unknown }
    if (typeof parsed.error === 'string') return parsed.error.slice(0, 200)
    if (parsed.error && typeof parsed.error === 'object' && typeof (parsed.error as { message?: unknown }).message === 'string') {
      return ((parsed.error as { message: string }).message).slice(0, 200)
    }
    if (typeof parsed.message === 'string') return parsed.message.slice(0, 200)
  } catch {
    // Corps non JSON : on retombe sur le texte brut.
  }
  return body.trim().slice(0, 200)
}

async function safeReadText(response: Response): Promise<string> {
  try {
    return await response.text()
  } catch {
    return ''
  }
}

function describeHttpError(status: number, body: string): string {
  const detail = extractErrorMessage(body)
  const suffix = detail ? ` — ${detail}` : '.'
  if (status === 401 || status === 403) {
    return `Accès refusé par le fournisseur (code ${status}). Vérifiez la clé API${suffix}`
  }
  if (status === 404) {
    return `Service introuvable (code 404). Vérifiez l'adresse et le nom du modèle${suffix}`
  }
  if (status === 429) {
    return 'Le fournisseur limite le nombre de requêtes (code 429). Réessayez dans quelques instants.'
  }
  if (status >= 500) {
    return `Le fournisseur a rencontré une erreur interne (code ${status}). Réessayez plus tard.`
  }
  return `Le fournisseur a refusé la requête (code ${status})${detail ? ` : ${detail}` : '.'}`
}

function networkErrorMessage(config: AiRuntimeConfig): string {
  if (config.provider === 'ollama') {
    return `Impossible de joindre Ollama à l'adresse ${config.baseUrl}. Vérifiez qu'Ollama est lancé (commande « ollama serve »).`
  }
  return `Impossible de joindre le fournisseur à l'adresse ${config.baseUrl}. Vérifiez votre connexion internet et l'adresse configurée.`
}

/** Lit un flux texte ligne par ligne (NDJSON ou SSE). */
async function readLines(
  body: ReadableStream<Uint8Array>,
  onLine: (line: string) => void,
): Promise<void> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    let newlineIndex = buffer.indexOf('\n')
    while (newlineIndex >= 0) {
      const line = buffer.slice(0, newlineIndex).trim()
      buffer = buffer.slice(newlineIndex + 1)
      if (line) onLine(line)
      newlineIndex = buffer.indexOf('\n')
    }
  }
  buffer += decoder.decode()
  const rest = buffer.trim()
  if (rest) onLine(rest)
}

function consumeOllamaStream(body: ReadableStream<Uint8Array>, onDelta: (delta: string) => void): Promise<string> {
  let full = ''
  let streamError: string | null = null
  return readLines(body, (line) => {
    let parsed: unknown
    try {
      parsed = JSON.parse(line)
    } catch {
      return
    }
    const chunk = parsed as { message?: { content?: unknown }; response?: unknown; error?: unknown }
    if (typeof chunk.error === 'string' && chunk.error) {
      streamError = chunk.error
      return
    }
    const delta =
      typeof chunk.message?.content === 'string'
        ? chunk.message.content
        : typeof chunk.response === 'string'
          ? chunk.response
          : ''
    if (delta) {
      full += delta
      onDelta(delta)
    }
  }).then(() => {
    if (streamError) {
      throw new AppError('AI_REQUEST_FAILED', `Ollama a renvoyé une erreur : ${streamError}`)
    }
    return full
  })
}

function consumeOpenAiStream(body: ReadableStream<Uint8Array>, onDelta: (delta: string) => void): Promise<string> {
  let full = ''
  let finished = false
  let streamError: string | null = null
  return readLines(body, (line) => {
    if (finished || !line.startsWith('data:')) return
    const payload = line.slice(5).trim()
    if (!payload) return
    if (payload === '[DONE]') {
      finished = true
      return
    }
    let parsed: unknown
    try {
      parsed = JSON.parse(payload)
    } catch {
      return
    }
    const chunk = parsed as {
      choices?: Array<{ delta?: { content?: unknown }; message?: { content?: unknown } }>
      error?: { message?: unknown } | unknown
    }
    if (chunk.error) {
      streamError =
        typeof chunk.error === 'string'
          ? chunk.error
          : typeof (chunk.error as { message?: unknown }).message === 'string'
            ? ((chunk.error as { message: string }).message)
            : 'erreur inconnue'
      return
    }
    const choice = chunk.choices?.[0]
    const delta =
      typeof choice?.delta?.content === 'string'
        ? choice.delta.content
        : typeof choice?.message?.content === 'string'
          ? choice.message.content
          : ''
    if (delta) {
      full += delta
      onDelta(delta)
    }
  }).then(() => {
    if (streamError) {
      throw new AppError('AI_REQUEST_FAILED', `Le fournisseur a renvoyé une erreur : ${streamError}`)
    }
    return full
  })
}

export interface StreamChatOptions {
  config: AiRuntimeConfig
  apiKey: string | null
  messages: ChatMessage[]
  onDelta: (delta: string) => void
  signal?: AbortSignal
  fetchImpl?: typeof fetch
}

/** Envoie une conversation au fournisseur configuré et diffuse la réponse au fil de l'eau. */
export async function streamChat(options: StreamChatOptions): Promise<string> {
  const { config, apiKey, messages, onDelta, signal } = options
  const fetchImpl = options.fetchImpl ?? fetch

  if (config.provider === 'openai-compatible' && !apiKey) {
    throw new AppError(
      'AI_NOT_CONFIGURED',
      "Aucune clé API n'est enregistrée. Ajoutez votre clé dans les paramètres pour utiliser ce fournisseur.",
    )
  }

  try {
    let response: Response
    if (config.provider === 'ollama') {
      response = await fetchImpl(`${config.baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: config.model, messages, stream: true }),
        signal,
      })
    } else {
      response = await fetchImpl(`${config.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey ?? ''}`,
        },
        body: JSON.stringify({ model: config.model, messages, stream: true }),
        signal,
      })
    }

    if (!response.ok) {
      const body = await safeReadText(response)
      throw new AppError('AI_REQUEST_FAILED', describeHttpError(response.status, body))
    }
    if (!response.body) {
      throw new AppError('AI_REQUEST_FAILED', "Le fournisseur n'a renvoyé aucune réponse.")
    }
    return config.provider === 'ollama'
      ? await consumeOllamaStream(response.body, onDelta)
      : await consumeOpenAiStream(response.body, onDelta)
  } catch (error) {
    if (error instanceof AppError) throw error
    if (isAbortError(error, signal)) {
      throw new AppError('AI_CANCELLED', 'Requête annulée.')
    }
    throw new AppError('AI_REQUEST_FAILED', networkErrorMessage(config))
  }
}

export interface TestConnectionOptions {
  stored: StoredAiSettings
  apiKey: string | null
  fetchImpl?: typeof fetch
}

/** Vérifie que le fournisseur configuré répond. Ne lève jamais : renvoie un résultat lisible. */
export async function testConnection(options: TestConnectionOptions): Promise<AiTestResult> {
  const { stored, apiKey } = options
  const fetchImpl = options.fetchImpl ?? fetch

  if (stored.provider === 'none') {
    return { ok: false, message: "Aucun fournisseur d'IA n'est configuré." }
  }

  let config: AiRuntimeConfig
  try {
    config = resolveRuntimeConfig(stored)
  } catch (error) {
    return { ok: false, message: errorMessage(error) }
  }
  if (config.provider === 'openai-compatible' && !apiKey) {
    return { ok: false, message: "Aucune clé API n'est enregistrée pour ce fournisseur." }
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 10_000)
  try {
    if (config.provider === 'ollama') {
      const response = await fetchImpl(`${config.baseUrl}/api/tags`, { signal: controller.signal })
      if (!response.ok) {
        return { ok: false, message: describeHttpError(response.status, await safeReadText(response)) }
      }
      const data = (await response.json()) as { models?: Array<{ name?: unknown }> }
      const names = (data.models ?? [])
        .map((model) => (typeof model.name === 'string' ? model.name : ''))
        .filter((name) => name.length > 0)
      const hasModel = names.some((name) => name === config.model || name.startsWith(`${config.model}:`))
      if (!hasModel) {
        return {
          ok: true,
          message: `Connexion réussie (${names.length} modèle(s) disponible(s)). Attention : le modèle « ${config.model} » n'apparaît pas dans la liste ; téléchargez-le avec « ollama pull ${config.model} ».`,
        }
      }
      return {
        ok: true,
        message: `Connexion réussie à Ollama (${names.length} modèle(s) disponible(s), dont « ${config.model} »).`,
      }
    }

    const response = await fetchImpl(`${config.baseUrl}/models`, {
      headers: { Authorization: `Bearer ${apiKey ?? ''}` },
      signal: controller.signal,
    })
    if (!response.ok) {
      return { ok: false, message: describeHttpError(response.status, await safeReadText(response)) }
    }
    return { ok: true, message: 'Connexion réussie au fournisseur compatible OpenAI.' }
  } catch (error) {
    if (controller.signal.aborted) {
      return { ok: false, message: "Le serveur n'a pas répondu à temps (délai de 10 secondes dépassé)." }
    }
    if (isAbortError(error)) {
      return { ok: false, message: 'Requête annulée.' }
    }
    return { ok: false, message: networkErrorMessage(config) }
  } finally {
    clearTimeout(timeout)
  }
}
