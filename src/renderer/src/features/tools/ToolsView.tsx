import { useCallback, useMemo, useState, type JSX } from 'react'
import { Copy, Eraser, RefreshCw } from 'lucide-react'
import {
  countText,
  decodeBase64,
  encodeBase64,
  estimatePasswordStrength,
  formatJson,
  generatePassword,
  generateUuids,
  MAX_UUID_BATCH,
  minifyJson,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  type PasswordOptions,
} from '@renderer/lib/tools/textTools'
import { Button } from '@renderer/components/ui/Button'
import { useToast } from '@renderer/components/ui/Toast'

type ToolId = 'json' | 'base64' | 'uuid' | 'password' | 'counter'

const TOOLS: Array<{ id: ToolId; label: string }> = [
  { id: 'json', label: 'JSON' },
  { id: 'base64', label: 'Base64' },
  { id: 'uuid', label: 'UUID' },
  { id: 'password', label: 'Mot de passe' },
  { id: 'counter', label: 'Texte' },
]

function useCopy(): (text: string, label?: string) => void {
  const { toast } = useToast()
  return useCallback(
    (text: string, label = 'Texte copié dans le presse-papiers.') => {
      if (!text) {
        toast('Rien à copier.', 'warning')
        return
      }
      navigator.clipboard
        .writeText(text)
        .then(() => toast(label, 'success'))
        .catch(() => toast('Impossible de copier dans le presse-papiers.', 'error'))
    },
    [toast],
  )
}

// --- JSON --------------------------------------------------------------------

function JsonTool(): JSX.Element {
  const copy = useCopy()
  const [input, setInput] = useState('')
  const [output, setOutput] = useState('')
  const [error, setError] = useState<string | null>(null)

  const run = (mode: 'format' | 'minify'): void => {
    const result = mode === 'format' ? formatJson(input) : minifyJson(input)
    if (result.ok) {
      setOutput(result.output)
      setError(null)
    } else {
      setOutput('')
      setError(result.error)
    }
  }

  return (
    <div className="tool-panel">
      <p className="tool-panel__hint">
        Collez un JSON pour le formater (indentation 2 espaces) ou le minifier. Le contenu reste sur cet
        appareil.
      </p>
      <label className="field">
        <span className="field__label">JSON à traiter</span>
        <textarea
          className="input textarea code-area"
          value={input}
          onChange={(event) => {
            setInput(event.target.value)
            setError(null)
          }}
          placeholder='{"exemple": [1, 2, 3], "nom": "CODUNK"}'
          rows={7}
          spellCheck={false}
        />
      </label>
      <div className="tool-panel__actions">
        <Button variant="primary" onClick={() => run('format')}>
          Formater
        </Button>
        <Button onClick={() => run('minify')}>Minifier</Button>
        <Button
          variant="ghost"
          icon={<Copy size={15} aria-hidden="true" />}
          disabled={!output}
          onClick={() => copy(output, 'JSON copié.')}
        >
          Copier
        </Button>
        <Button
          variant="ghost"
          icon={<Eraser size={15} aria-hidden="true" />}
          onClick={() => {
            setInput('')
            setOutput('')
            setError(null)
          }}
        >
          Effacer
        </Button>
      </div>
      {error ? (
        <div className="inline-error" role="alert">
          {error}
        </div>
      ) : null}
      <label className="field">
        <span className="field__label">Résultat</span>
        <textarea
          className="input textarea code-area"
          value={output}
          readOnly
          rows={7}
          placeholder="Le résultat apparaîtra ici."
          spellCheck={false}
        />
      </label>
    </div>
  )
}

// --- Base64 ------------------------------------------------------------------

function Base64Tool(): JSX.Element {
  const copy = useCopy()
  const [mode, setMode] = useState<'encode' | 'decode'>('encode')
  const [input, setInput] = useState('')

  const result = useMemo(() => {
    if (mode === 'encode') {
      return { ok: true as const, output: input ? encodeBase64(input) : '', error: null }
    }
    if (!input.trim()) return { ok: true as const, output: '', error: null }
    const decoded = decodeBase64(input)
    return decoded.ok
      ? { ok: true as const, output: decoded.output, error: null }
      : { ok: false as const, output: '', error: decoded.error }
  }, [mode, input])

  return (
    <div className="tool-panel">
      <p className="tool-panel__hint">
        Encodez du texte UTF-8 (accents et emojis compris) en Base64, ou décodez du Base64 vers du texte.
      </p>
      <div className="segmented" role="group" aria-label="Sens de conversion">
        <button
          type="button"
          className={`segmented__btn${mode === 'encode' ? ' segmented__btn--active' : ''}`}
          aria-pressed={mode === 'encode'}
          onClick={() => setMode('encode')}
        >
          Texte → Base64
        </button>
        <button
          type="button"
          className={`segmented__btn${mode === 'decode' ? ' segmented__btn--active' : ''}`}
          aria-pressed={mode === 'decode'}
          onClick={() => setMode('decode')}
        >
          Base64 → Texte
        </button>
      </div>
      <label className="field">
        <span className="field__label">{mode === 'encode' ? 'Texte à encoder' : 'Base64 à décoder'}</span>
        <textarea
          className="input textarea code-area"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder={mode === 'encode' ? 'Bonjour le monde 👋' : 'Qm9uam91ciBsZSBtb25kZQ=='}
          rows={6}
          spellCheck={false}
        />
      </label>
      {result.error ? (
        <div className="inline-error" role="alert">
          {result.error}
        </div>
      ) : null}
      <label className="field">
        <span className="field__label">Résultat</span>
        <textarea
          className="input textarea code-area"
          value={result.output}
          readOnly
          rows={6}
          placeholder="Le résultat apparaîtra ici."
          spellCheck={false}
        />
      </label>
      <div className="tool-panel__actions">
        <Button
          variant="primary"
          icon={<Copy size={15} aria-hidden="true" />}
          disabled={!result.output}
          onClick={() => copy(result.output, 'Résultat copié.')}
        >
          Copier le résultat
        </Button>
      </div>
    </div>
  )
}

// --- UUID --------------------------------------------------------------------

function UuidTool(): JSX.Element {
  const copy = useCopy()
  const [countInput, setCountInput] = useState('1')
  const [uuids, setUuids] = useState<string[]>(() => generateUuids(1))
  const [error, setError] = useState<string | null>(null)

  const generate = (): void => {
    const count = Number(countInput)
    try {
      setUuids(generateUuids(count))
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nombre invalide.')
    }
  }

  return (
    <div className="tool-panel">
      <p className="tool-panel__hint">
        Générez des identifiants uniques universels (UUID v4) cryptographiquement aléatoires, de 1 à{' '}
        {MAX_UUID_BATCH} à la fois.
      </p>
      <div className="tool-panel__actions">
        <label className="field field--inline">
          <span className="field__label">Nombre</span>
          <input
            className="input input--short"
            type="number"
            min={1}
            max={MAX_UUID_BATCH}
            value={countInput}
            onChange={(event) => setCountInput(event.target.value)}
            aria-label="Nombre d'UUID à générer"
          />
        </label>
        <Button variant="primary" icon={<RefreshCw size={15} aria-hidden="true" />} onClick={generate}>
          Générer
        </Button>
        <Button
          variant="ghost"
          icon={<Copy size={15} aria-hidden="true" />}
          onClick={() => copy(uuids.join('\n'), 'UUID copiés.')}
        >
          Tout copier
        </Button>
      </div>
      {error ? (
        <div className="inline-error" role="alert">
          {error}
        </div>
      ) : null}
      <label className="field">
        <span className="field__label">UUID générés</span>
        <textarea
          className="input textarea code-area"
          value={uuids.join('\n')}
          readOnly
          rows={Math.min(10, Math.max(2, uuids.length))}
          spellCheck={false}
        />
      </label>
    </div>
  )
}

// --- Mot de passe ------------------------------------------------------------

const DEFAULT_PASSWORD_OPTIONS: PasswordOptions = {
  length: 16,
  lowercase: true,
  uppercase: true,
  digits: true,
  symbols: true,
}

function PasswordTool(): JSX.Element {
  const copy = useCopy()
  const [options, setOptions] = useState<PasswordOptions>(DEFAULT_PASSWORD_OPTIONS)
  const [password, setPassword] = useState(() => generatePassword(DEFAULT_PASSWORD_OPTIONS))
  const [error, setError] = useState<string | null>(null)

  const generateWith = (next: PasswordOptions): void => {
    setOptions(next)
    try {
      setPassword(generatePassword(next))
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Options invalides.')
    }
  }

  const strength = estimatePasswordStrength(password)

  return (
    <div className="tool-panel">
      <p className="tool-panel__hint">
        Générez un mot de passe robuste avec le générateur aléatoire cryptographique du système. Rien n'est
        enregistré ni transmis.
      </p>

      <div className="password-output">
        <code className="password-output__value" aria-live="polite">
          {password}
        </code>
        <div className="password-output__actions">
          <Button
            variant="primary"
            icon={<RefreshCw size={15} aria-hidden="true" />}
            onClick={() => generateWith(options)}
          >
            Régénérer
          </Button>
          <Button
            icon={<Copy size={15} aria-hidden="true" />}
            onClick={() => copy(password, 'Mot de passe copié.')}
          >
            Copier
          </Button>
        </div>
      </div>

      <div className="strength" aria-label={`Force du mot de passe : ${strength.label}`}>
        <div className="strength__bars" aria-hidden="true">
          {[1, 2, 3, 4].map((level) => (
            <span
              key={level}
              className={`strength__bar${strength.score >= level ? ` strength__bar--${strength.score}` : ''}`}
            />
          ))}
        </div>
        <span className="strength__label">Force : {strength.label}</span>
      </div>

      {error ? (
        <div className="inline-error" role="alert">
          {error}
        </div>
      ) : null}

      <label className="field">
        <span className="field__label">
          Longueur : {options.length} caractères (min. {PASSWORD_MIN_LENGTH}, max. {PASSWORD_MAX_LENGTH})
        </span>
        <input
          className="range"
          type="range"
          min={PASSWORD_MIN_LENGTH}
          max={64}
          value={options.length}
          onChange={(event) => generateWith({ ...options, length: Number(event.target.value) })}
        />
      </label>

      <fieldset className="checkbox-group">
        <legend className="field__label">Types de caractères</legend>
        {(
          [
            ['lowercase', 'Minuscules (a-z)'],
            ['uppercase', 'Majuscules (A-Z)'],
            ['digits', 'Chiffres (0-9)'],
            ['symbols', 'Symboles (!@#$…)'],
          ] as const
        ).map(([key, label]) => (
          <label key={key} className="checkbox">
            <input
              type="checkbox"
              checked={options[key]}
              onChange={(event) => generateWith({ ...options, [key]: event.target.checked })}
            />
            <span>{label}</span>
          </label>
        ))}
      </fieldset>
    </div>
  )
}

// --- Compteur de texte -------------------------------------------------------

function CounterTool(): JSX.Element {
  const [text, setText] = useState('')
  const stats = useMemo(() => countText(text), [text])

  const items: Array<{ label: string; value: string }> = [
    { label: 'Mots', value: String(stats.words) },
    { label: 'Caractères', value: String(stats.characters) },
    { label: 'Sans espaces', value: String(stats.charactersNoSpaces) },
    { label: 'Phrases', value: String(stats.sentences) },
    { label: 'Lignes', value: String(stats.lines) },
    {
      label: 'Lecture estimée',
      value: stats.readingMinutes === 0 ? '—' : `${stats.readingMinutes} min`,
    },
  ]

  return (
    <div className="tool-panel">
      <p className="tool-panel__hint">
        Comptez mots, caractères, phrases et lignes en direct. Estimation de lecture : 200 mots par minute.
      </p>
      <label className="field">
        <span className="field__label">Texte à analyser</span>
        <textarea
          className="input textarea"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="Collez ou saisissez votre texte ici…"
          rows={8}
        />
      </label>
      <dl className="stat-grid stat-grid--compact">
        {items.map((item) => (
          <div key={item.label} className="stat-tile">
            <dt>{item.label}</dt>
            <dd>{item.value}</dd>
          </div>
        ))}
      </dl>
      <div className="tool-panel__actions">
        <Button
          variant="ghost"
          icon={<Eraser size={15} aria-hidden="true" />}
          disabled={!text}
          onClick={() => setText('')}
        >
          Effacer
        </Button>
      </div>
    </div>
  )
}

// --- Vue principale ----------------------------------------------------------

export function ToolsView(): JSX.Element {
  const [active, setActive] = useState<ToolId>('json')

  return (
    <div className="view-stack">
      <div className="card tools-card">
        <div className="segmented segmented--wrap" role="tablist" aria-label="Choix de l'outil">
          {TOOLS.map((tool) => (
            <button
              key={tool.id}
              type="button"
              role="tab"
              aria-selected={active === tool.id}
              className={`segmented__btn${active === tool.id ? ' segmented__btn--active' : ''}`}
              onClick={() => setActive(tool.id)}
            >
              {tool.label}
            </button>
          ))}
        </div>
        <div className="tool-panel__body" role="tabpanel">
          {active === 'json' ? <JsonTool /> : null}
          {active === 'base64' ? <Base64Tool /> : null}
          {active === 'uuid' ? <UuidTool /> : null}
          {active === 'password' ? <PasswordTool /> : null}
          {active === 'counter' ? <CounterTool /> : null}
        </div>
      </div>
    </div>
  )
}
