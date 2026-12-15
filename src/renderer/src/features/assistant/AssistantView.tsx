import { useCallback, useEffect, useRef, useState, type JSX, type KeyboardEvent } from 'react'
import { AlertTriangle, Bot, Eraser, RefreshCw, Send, Settings as SettingsIcon, Sparkles, Square } from 'lucide-react'
import { errorMessage } from '@shared/errors'
import type { AiConfigPublic, ChatMessage } from '@shared/types'
import { api } from '@renderer/lib/api'
import { renderMarkdown } from '@renderer/lib/markdown'
import { Button } from '@renderer/components/ui/Button'
import { EmptyState } from '@renderer/components/ui/EmptyState'
import { Spinner } from '@renderer/components/ui/Spinner'

interface AssistantViewProps {
  onNavigateToSettings: () => void
}

const SYSTEM_PROMPT: ChatMessage = {
  role: 'system',
  content:
    "Tu es l'assistant intégré de CODUNK PRO. Réponds de façon claire, concise et utile, en français par défaut.",
}

const MAX_CONTEXT_MESSAGES = 20

const SUGGESTIONS = [
  'Explique-moi le fonctionnement de SQLite en quelques points.',
  'Propose-moi un plan de journée pour organiser mes tâches.',
  'Rédige un brouillon d’e-mail professionnel pour relancer un client.',
]

function providerLabel(config: AiConfigPublic): string {
  if (config.provider === 'ollama') return 'Ollama (local)'
  if (config.provider === 'openai-compatible') return 'Compatible OpenAI'
  return 'Aucun'
}

export function AssistantView({ onNavigateToSettings }: AssistantViewProps): JSX.Element {
  const [config, setConfig] = useState<AiConfigPublic | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [streaming, setStreaming] = useState(false)
  const [streamError, setStreamError] = useState<string | null>(null)

  const messagesRef = useRef<ChatMessage[]>([])
  messagesRef.current = messages
  const streamingRef = useRef(false)
  const activeRequestRef = useRef<string | null>(null)
  const unsubscribeRef = useRef<(() => void) | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)

  const loadConfig = useCallback(async (): Promise<void> => {
    setLoading(true)
    setLoadError(null)
    try {
      setConfig(await api.ai.getConfig())
    } catch (error) {
      setLoadError(errorMessage(error))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadConfig()
  }, [loadConfig])

  // Nettoyage : coupe l'écoute des fragments et annule une requête en cours.
  useEffect(
    () => () => {
      unsubscribeRef.current?.()
      unsubscribeRef.current = null
      const requestId = activeRequestRef.current
      if (requestId) void api.ai.cancel(requestId).catch(() => undefined)
    },
    [],
  )

  // Défilement automatique vers le dernier message.
  useEffect(() => {
    const node = scrollRef.current
    if (node) node.scrollTop = node.scrollHeight
  }, [messages])

  const sendMessage = useCallback(async (text: string): Promise<void> => {
    const trimmed = text.trim()
    if (!trimmed || streamingRef.current) return

    const requestId = crypto.randomUUID()
    const history: ChatMessage[] = [
      ...messagesRef.current.filter((message) => message.content.trim().length > 0).slice(-MAX_CONTEXT_MESSAGES),
      { role: 'user', content: trimmed },
    ]
    const payload: ChatMessage[] = [SYSTEM_PROMPT, ...history]

    streamingRef.current = true
    activeRequestRef.current = requestId
    setStreaming(true)
    setStreamError(null)
    setInput('')
    setMessages([...history, { role: 'assistant', content: '' }])

    unsubscribeRef.current?.()
    unsubscribeRef.current = api.ai.onChunk((event) => {
      if (event.requestId !== requestId) return
      setMessages((list) => {
        const last = list[list.length - 1]
        if (!last || last.role !== 'assistant') return list
        const next = [...list]
        next[next.length - 1] = { ...last, content: last.content + event.delta }
        return next
      })
    })

    try {
      const full = await api.ai.chat(requestId, payload)
      setMessages((list) => {
        const last = list[list.length - 1]
        if (!last || last.role !== 'assistant') return list
        const next = [...list]
        next[next.length - 1] = { ...last, content: full || last.content || '(réponse vide)' }
        return next
      })
    } catch (error) {
      const message = errorMessage(error)
      const cancelled = message.toLowerCase().includes('annulée')
      if (!cancelled) setStreamError(message)
      // Retire la bulle assistant vide laissée en attente.
      setMessages((list) => {
        const last = list[list.length - 1]
        if (last && last.role === 'assistant' && last.content.length === 0) return list.slice(0, -1)
        return list
      })
    } finally {
      unsubscribeRef.current?.()
      unsubscribeRef.current = null
      activeRequestRef.current = null
      streamingRef.current = false
      setStreaming(false)
    }
  }, [])

  const handleStop = (): void => {
    const requestId = activeRequestRef.current
    if (requestId) void api.ai.cancel(requestId).catch(() => undefined)
  }

  const handleClear = (): void => {
    if (streamingRef.current) return
    setMessages([])
    setStreamError(null)
  }

  const handleRetry = (): void => {
    const list = messagesRef.current
    for (let index = list.length - 1; index >= 0; index -= 1) {
      const message = list[index]
      if (message && message.role === 'user') {
        setMessages(list.slice(0, index))
        setStreamError(null)
        void sendMessage(message.content)
        return
      }
    }
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      void sendMessage(input)
    }
  }

  if (loading) {
    return (
      <div className="card">
        <Spinner label="Chargement de la configuration…" />
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="card error-box" role="alert">
        <AlertTriangle size={18} aria-hidden="true" />
        <p>{loadError}</p>
        <Button size="sm" icon={<RefreshCw size={14} aria-hidden="true" />} onClick={() => void loadConfig()}>
          Réessayer
        </Button>
      </div>
    )
  }

  if (!config || config.provider === 'none') {
    return (
      <div className="card assistant-empty">
        <EmptyState
          icon={<Sparkles size={28} aria-hidden="true" />}
          title="Assistant IA optionnel"
          description="Activez l'assistant avec Ollama (modèle local, gratuit) ou avec votre propre clé API (BYOK). Sans configuration, aucune donnée ne quitte votre appareil. L'assistant n'est jamais requis pour utiliser CODUNK PRO."
          action={
            <Button
              variant="primary"
              icon={<SettingsIcon size={16} aria-hidden="true" />}
              onClick={onNavigateToSettings}
            >
              Configurer l'assistant
            </Button>
          }
        />
      </div>
    )
  }

  return (
    <div className="assistant-layout">
      <div className="card assistant-bar">
        <div className="assistant-bar__info">
          <Bot size={18} aria-hidden="true" />
          <span>
            {providerLabel(config)} · <strong>{config.model || 'modèle non défini'}</strong>
          </span>
        </div>
        <div className="assistant-bar__actions">
          <Button
            size="sm"
            variant="ghost"
            icon={<Eraser size={14} aria-hidden="true" />}
            disabled={messages.length === 0 || streaming}
            onClick={handleClear}
          >
            Effacer
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon={<SettingsIcon size={14} aria-hidden="true" />}
            onClick={onNavigateToSettings}
          >
            Paramètres IA
          </Button>
        </div>
      </div>

      <section className="card assistant-chat" aria-label="Conversation">
        <div className="assistant-messages" ref={scrollRef} aria-live="polite">
          {messages.length === 0 ? (
            <div className="assistant-welcome">
              <Sparkles size={26} aria-hidden="true" />
              <h3>Posez votre première question</h3>
              <p>Vos messages ne sont envoyés qu'au fournisseur que vous avez configuré.</p>
              <div className="assistant-suggestions">
                {SUGGESTIONS.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    className="suggestion-chip"
                    onClick={() => setInput(suggestion)}
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((message, index) => {
              const isLast = index === messages.length - 1
              const waiting = streaming && isLast && message.role === 'assistant' && message.content === ''
              return (
                <div key={index} className={`chat-bubble chat-bubble--${message.role}`}>
                  {message.role === 'assistant' ? (
                    waiting ? (
                      <span className="typing-indicator" aria-label="Réponse en cours de rédaction">
                        <span />
                        <span />
                        <span />
                      </span>
                    ) : (
                      <div
                        className="markdown-body"
                        // HTML assaini par DOMPurify dans renderMarkdown().
                        dangerouslySetInnerHTML={{ __html: renderMarkdown(message.content) }}
                      />
                    )
                  ) : (
                    <p>{message.content}</p>
                  )}
                </div>
              )
            })
          )}
        </div>

        {streamError ? (
          <div className="inline-error assistant-error" role="alert">
            <span>{streamError}</span>
            <Button size="sm" onClick={handleRetry}>
              Réessayer
            </Button>
          </div>
        ) : null}

        <div className="assistant-composer">
          <textarea
            className="input textarea assistant-composer__input"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Écrivez votre message… (Entrée pour envoyer, Maj+Entrée pour un saut de ligne)"
            aria-label="Message à envoyer à l'assistant"
            rows={2}
            maxLength={32000}
          />
          {streaming ? (
            <Button variant="danger" icon={<Square size={15} aria-hidden="true" />} onClick={handleStop}>
              Arrêter
            </Button>
          ) : (
            <Button
              variant="primary"
              icon={<Send size={15} aria-hidden="true" />}
              disabled={!input.trim()}
              onClick={() => void sendMessage(input)}
            >
              Envoyer
            </Button>
          )}
        </div>
        <p className="assistant-disclaimer">
          L'IA est optionnelle : vos messages ne quittent cet appareil que vers le fournisseur configuré,
          lorsque vous cliquez sur « Envoyer ».
        </p>
      </section>
    </div>
  )
}
