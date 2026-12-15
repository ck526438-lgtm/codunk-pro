import { describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_OLLAMA_URL,
  DEFAULT_OPENAI_MODEL,
  DEFAULT_OPENAI_URL,
  defaultBaseUrl,
  defaultModel,
  resolveRuntimeConfig,
  streamChat,
  testConnection,
  validateBaseUrl,
} from '@main/services/ai.service'
import { AppError } from '@shared/errors'

function streamFrom(text: string): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder()
  return new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode(text))
      controller.close()
    },
  })
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const OLLAMA_CONFIG = { provider: 'ollama' as const, baseUrl: DEFAULT_OLLAMA_URL, model: 'llama3.2' }
const OPENAI_CONFIG = {
  provider: 'openai-compatible' as const,
  baseUrl: DEFAULT_OPENAI_URL,
  model: DEFAULT_OPENAI_MODEL,
}

describe('validateBaseUrl', () => {
  it('accepte HTTPS et HTTP local', () => {
    expect(validateBaseUrl('https://api.exemple.fr/v1/')).toBe('https://api.exemple.fr/v1')
    expect(validateBaseUrl('http://127.0.0.1:11434')).toBe('http://127.0.0.1:11434')
    expect(validateBaseUrl('http://localhost:11434/')).toBe('http://localhost:11434')
  })

  it('refuse HTTP distant, les identifiants et les paramètres', () => {
    expect(() => validateBaseUrl('http://api.exemple.fr')).toThrowError(AppError)
    expect(() => validateBaseUrl('https://user:pass@api.exemple.fr')).toThrowError(/identifiants/)
    expect(() => validateBaseUrl('https://api.exemple.fr?key=1')).toThrowError(/paramètres/)
    expect(() => validateBaseUrl('ftp://exemple.fr')).toThrowError(AppError)
    expect(() => validateBaseUrl('pas une url')).toThrowError(/invalide/)
  })
})

describe('resolveRuntimeConfig', () => {
  it('applique les valeurs par défaut', () => {
    expect(resolveRuntimeConfig({ provider: 'ollama', baseUrl: '', model: 'llama3.2' })).toEqual({
      provider: 'ollama',
      baseUrl: DEFAULT_OLLAMA_URL,
      model: 'llama3.2',
    })
    expect(resolveRuntimeConfig({ provider: 'openai-compatible', baseUrl: '', model: '' })).toEqual({
      provider: 'openai-compatible',
      baseUrl: DEFAULT_OPENAI_URL,
      model: DEFAULT_OPENAI_MODEL,
    })
  })

  it('exige un fournisseur et un modèle pour Ollama', () => {
    expect(() => resolveRuntimeConfig({ provider: 'none', baseUrl: '', model: '' })).toThrowError(AppError)
    expect(() => resolveRuntimeConfig({ provider: 'ollama', baseUrl: '', model: '' })).toThrowError(/modèle/)
    expect(defaultBaseUrl('none')).toBe('')
    expect(defaultModel('ollama')).toBe('')
  })
})

describe('streamChat — Ollama', () => {
  it('diffuse les fragments NDJSON et renvoie le texte complet', async () => {
    const ndjson = [
      JSON.stringify({ message: { content: 'Bonjour' }, done: false }),
      JSON.stringify({ message: { content: ' le ' }, done: false }),
      JSON.stringify({ message: { content: 'monde' }, done: false }),
      JSON.stringify({ done: true }),
    ].join('\n')
    const fetchImpl = vi.fn(async () => new Response(streamFrom(ndjson), { status: 200 }))
    const deltas: string[] = []

    const full = await streamChat({
      config: OLLAMA_CONFIG,
      apiKey: null,
      messages: [{ role: 'user', content: 'Salut' }],
      onDelta: (delta) => deltas.push(delta),
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })

    expect(full).toBe('Bonjour le monde')
    expect(deltas).toEqual(['Bonjour', ' le ', 'monde'])
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(`${DEFAULT_OLLAMA_URL}/api/chat`)
    expect(JSON.parse(String(init.body))).toMatchObject({ model: 'llama3.2', stream: true })
  })

  it('propage une erreur renvoyée dans le flux', async () => {
    const fetchImpl = vi.fn(async () => new Response(streamFrom('{"error":"model not found"}\n'), { status: 200 }))
    await expect(
      streamChat({
        config: OLLAMA_CONFIG,
        apiKey: null,
        messages: [{ role: 'user', content: 'Salut' }],
        onDelta: () => undefined,
        fetchImpl: fetchImpl as unknown as typeof fetch,
      }),
    ).rejects.toThrowError(/model not found/)
  })
})

describe('streamChat — compatible OpenAI', () => {
  it('envoie la clé Bearer et lit le flux SSE', async () => {
    const sse = [
      'data: {"choices":[{"delta":{"role":"assistant"}}]}',
      '',
      'data: {"choices":[{"delta":{"content":"Bon"}}]}',
      'data: {"choices":[{"delta":{"content":"jour"}}]}',
      'data: [DONE]',
      '',
    ].join('\n')
    const fetchImpl = vi.fn(async () => new Response(streamFrom(sse), { status: 200 }))
    const deltas: string[] = []

    const full = await streamChat({
      config: OPENAI_CONFIG,
      apiKey: 'sk-test-123',
      messages: [{ role: 'user', content: 'Salut' }],
      onDelta: (delta) => deltas.push(delta),
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })

    expect(full).toBe('Bonjour')
    expect(deltas).toEqual(['Bon', 'jour'])
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(`${DEFAULT_OPENAI_URL}/chat/completions`)
    expect((init.headers as Record<string, string>)['Authorization']).toBe('Bearer sk-test-123')
  })

  it('refuse une requête sans clé API', async () => {
    const fetchImpl = vi.fn()
    await expect(
      streamChat({
        config: OPENAI_CONFIG,
        apiKey: null,
        messages: [{ role: 'user', content: 'Salut' }],
        onDelta: () => undefined,
        fetchImpl: fetchImpl as unknown as typeof fetch,
      }),
    ).rejects.toThrowError(/clé API/)
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('traduit une erreur 401 en message clair', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ error: { message: 'Incorrect API key provided' } }, 401),
    )
    await expect(
      streamChat({
        config: OPENAI_CONFIG,
        apiKey: 'sk-mauvaise',
        messages: [{ role: 'user', content: 'Salut' }],
        onDelta: () => undefined,
        fetchImpl: fetchImpl as unknown as typeof fetch,
      }),
    ).rejects.toThrowError(/Accès refusé.*401.*clé API/)
  })

  it('signale une annulation via AbortSignal', async () => {
    const controller = new AbortController()
    const fetchImpl = vi.fn(async () => {
      controller.abort()
      const error = new Error('aborted')
      error.name = 'AbortError'
      throw error
    })
    await expect(
      streamChat({
        config: OLLAMA_CONFIG,
        apiKey: null,
        messages: [{ role: 'user', content: 'Salut' }],
        onDelta: () => undefined,
        signal: controller.signal,
        fetchImpl: fetchImpl as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({ code: 'AI_CANCELLED' })
  })

  it('signale un serveur injoignable', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError('fetch failed')
    })
    await expect(
      streamChat({
        config: OLLAMA_CONFIG,
        apiKey: null,
        messages: [{ role: 'user', content: 'Salut' }],
        onDelta: () => undefined,
        fetchImpl: fetchImpl as unknown as typeof fetch,
      }),
    ).rejects.toThrowError(/Impossible de joindre Ollama/)
  })
})

describe('testConnection', () => {
  it('réussit pour Ollama quand le modèle est présent', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ models: [{ name: 'llama3.2:latest' }] }))
    const result = await testConnection({
      stored: { provider: 'ollama', baseUrl: '', model: 'llama3.2' },
      apiKey: null,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })
    expect(result.ok).toBe(true)
    expect(result.message).toContain('Connexion réussie')
  })

  it('avertit si le modèle Ollama est absent', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ models: [{ name: 'mistral:latest' }] }))
    const result = await testConnection({
      stored: { provider: 'ollama', baseUrl: '', model: 'llama3.2' },
      apiKey: null,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })
    expect(result.ok).toBe(true)
    expect(result.message).toContain('ollama pull llama3.2')
  })

  it('échoue proprement sans lever pour OpenAI sans clé ou en erreur', async () => {
    const noKey = await testConnection({
      stored: { provider: 'openai-compatible', baseUrl: '', model: '' },
      apiKey: null,
    })
    expect(noKey.ok).toBe(false)

    const fetchImpl = vi.fn(async () => jsonResponse({ error: { message: 'bad key' } }, 401))
    const badKey = await testConnection({
      stored: { provider: 'openai-compatible', baseUrl: '', model: '' },
      apiKey: 'sk-bad',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })
    expect(badKey.ok).toBe(false)
    expect(badKey.message).toMatch(/401/)
  })

  it('réussit pour OpenAI avec une clé valide', async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      expect(String(input)).toBe(`${DEFAULT_OPENAI_URL}/models`)
      return jsonResponse({ data: [{ id: 'gpt-4o-mini' }] })
    })
    const result = await testConnection({
      stored: { provider: 'openai-compatible', baseUrl: '', model: '' },
      apiKey: 'sk-ok',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })
    expect(result.ok).toBe(true)
  })

  it('échoue proprement si le fournisseur est « none »', async () => {
    const result = await testConnection({ stored: { provider: 'none', baseUrl: '', model: '' }, apiKey: null })
    expect(result.ok).toBe(false)
  })
})
