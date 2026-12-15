import { useCallback, useEffect, useState, type JSX } from 'react'
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Database,
  Download,
  HardDrive,
  KeyRound,
  Monitor,
  Moon,
  Palette,
  RefreshCw,
  Save,
  ShieldCheck,
  Sun,
  Upload,
  XCircle,
} from 'lucide-react'
import { errorMessage } from '@shared/errors'
import type { AiConfigPublic, AiProvider, AiTestResult, AppInfo } from '@shared/types'
import { api } from '@renderer/lib/api'
import { useTheme } from '@renderer/lib/theme'
import { Button } from '@renderer/components/ui/Button'
import { ConfirmDialog } from '@renderer/components/ui/Modal'
import { Spinner } from '@renderer/components/ui/Spinner'
import { useToast } from '@renderer/components/ui/Toast'
import type { ThemeSetting } from '@shared/types'

const REPO_URL = 'https://github.com/ck526438-lgtm/codunk-pro'

const THEME_OPTIONS: Array<{ value: ThemeSetting; label: string; description: string; icon: JSX.Element }> = [
  { value: 'light', label: 'Clair', description: 'Fond lumineux', icon: <Sun size={18} aria-hidden="true" /> },
  { value: 'dark', label: 'Sombre', description: 'Reposant pour les yeux', icon: <Moon size={18} aria-hidden="true" /> },
  { value: 'system', label: 'Système', description: 'Suit le réglage Windows', icon: <Monitor size={18} aria-hidden="true" /> },
]

type DataAction = 'export' | 'import' | 'backup' | null

export function SettingsView(): JSX.Element {
  const { toast } = useToast()
  const { setting: themeSetting, setSetting: setThemeSetting } = useTheme()

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [aiConfig, setAiConfig] = useState<AiConfigPublic | null>(null)
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null)

  const [provider, setProvider] = useState<AiProvider>('none')
  const [baseUrl, setBaseUrl] = useState('')
  const [model, setModel] = useState('')
  const [apiKeyInput, setApiKeyInput] = useState('')

  const [savingAi, setSavingAi] = useState(false)
  const [savingKey, setSavingKey] = useState(false)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<AiTestResult | null>(null)
  const [dataAction, setDataAction] = useState<DataAction>(null)
  const [importConfirmOpen, setImportConfirmOpen] = useState(false)
  const isWeb = appInfo?.platform === 'web'

  const load = useCallback(async (): Promise<void> => {
    setLoading(true)
    setLoadError(null)
    try {
      const [config, info] = await Promise.all([api.ai.getConfig(), api.app.info()])
      setAiConfig(config)
      setAppInfo(info)
      setProvider(config.provider)
      setBaseUrl(config.provider === 'none' ? '' : config.baseUrl)
      setModel(config.provider === 'none' ? '' : config.model)
    } catch (error) {
      setLoadError(errorMessage(error))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const handleThemeChange = (value: ThemeSetting): void => {
    setThemeSetting(value).catch((error: unknown) => toast(errorMessage(error), 'error'))
  }

  const handleProviderChange = (next: AiProvider): void => {
    setProvider(next)
    // Les valeurs par défaut dépendent du fournisseur : on repart de ses placeholders.
    setBaseUrl('')
    setModel('')
    setTestResult(null)
  }

  const saveAiSettings = useCallback(async (): Promise<boolean> => {
    setSavingAi(true)
    try {
      await api.settings.set({ key: 'ai.provider', value: provider })
      await api.settings.set({ key: 'ai.baseUrl', value: baseUrl.trim() })
      await api.settings.set({ key: 'ai.model', value: model.trim() })
      setAiConfig(await api.ai.getConfig())
      return true
    } catch (error) {
      toast(errorMessage(error), 'error')
      return false
    } finally {
      setSavingAi(false)
    }
  }, [baseUrl, model, provider, toast])

  const handleSaveAi = async (): Promise<void> => {
    const ok = await saveAiSettings()
    if (ok) toast('Paramètres IA enregistrés.', 'success')
  }

  const handleTestConnection = async (): Promise<void> => {
    const ok = await saveAiSettings()
    if (!ok) return
    setTesting(true)
    setTestResult(null)
    try {
      setTestResult(await api.ai.testConnection())
    } catch (error) {
      setTestResult({ ok: false, message: errorMessage(error) })
    } finally {
      setTesting(false)
    }
  }

  const handleSaveKey = async (): Promise<void> => {
    const key = apiKeyInput.trim()
    if (!key) {
      toast("Saisissez une clé API avant de l'enregistrer.", 'warning')
      return
    }
    setSavingKey(true)
    try {
      setAiConfig(await api.ai.setApiKey(key))
      setApiKeyInput('')
      setTestResult(null)
      toast(
        appInfo?.platform === 'web'
          ? 'Clé API enregistrée dans ce navigateur.'
          : 'Clé API enregistrée (chiffrée sur cet appareil).',
        'success',
      )
    } catch (error) {
      toast(errorMessage(error), 'error')
    } finally {
      setSavingKey(false)
    }
  }

  const handleClearKey = async (): Promise<void> => {
    try {
      setAiConfig(await api.ai.clearApiKey())
      setApiKeyInput('')
      setTestResult(null)
      toast('Clé API supprimée.', 'success')
    } catch (error) {
      toast(errorMessage(error), 'error')
    }
  }

  const handleExport = async (): Promise<void> => {
    setDataAction('export')
    try {
      const result = await api.data.exportJson()
      if (result.saved) toast(`Export enregistré : ${result.filePath ?? ''}`, 'success')
      else toast('Export annulé.', 'info')
    } catch (error) {
      toast(errorMessage(error), 'error')
    } finally {
      setDataAction(null)
    }
  }

  const handleImport = async (): Promise<void> => {
    setDataAction('import')
    try {
      const result = await api.data.importJson()
      if (result.imported) {
        toast(result.message, 'success')
        // Recharge les paramètres importés (thème, IA…).
        await load()
        const settings = await api.settings.getAll().catch(() => null)
        const importedTheme = settings?.['theme']
        if (importedTheme === 'light' || importedTheme === 'dark' || importedTheme === 'system') {
          await setThemeSetting(importedTheme).catch(() => undefined)
        }
      } else {
        toast(result.message, 'info')
      }
    } catch (error) {
      toast(errorMessage(error), 'error')
    } finally {
      setDataAction(null)
      setImportConfirmOpen(false)
    }
  }

  const handleBackup = async (): Promise<void> => {
    setDataAction('backup')
    try {
      const result = await api.data.backupDb()
      if (result.saved) toast(`Sauvegarde enregistrée : ${result.filePath ?? ''}`, 'success')
      else toast('Sauvegarde annulée.', 'info')
    } catch (error) {
      toast(errorMessage(error), 'error')
    } finally {
      setDataAction(null)
    }
  }

  if (loading) {
    return (
      <div className="card">
        <Spinner label="Chargement des paramètres…" />
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="card error-box" role="alert">
        <AlertTriangle size={18} aria-hidden="true" />
        <p>{loadError}</p>
        <Button size="sm" icon={<RefreshCw size={14} aria-hidden="true" />} onClick={() => void load()}>
          Réessayer
        </Button>
      </div>
    )
  }

  const hasApiKey = aiConfig?.hasApiKey ?? false

  return (
    <div className="view-stack settings-stack">
      {/* Apparence */}
      <section className="card settings-card" aria-labelledby="settings-theme">
        <header className="settings-card__header">
          <Palette size={18} aria-hidden="true" />
          <div>
            <h3 id="settings-theme">Apparence</h3>
            <p>Choisissez le thème de l'interface. Le réglage est enregistré sur cet appareil.</p>
          </div>
        </header>
        <div className="theme-options" role="radiogroup" aria-labelledby="settings-theme">
          {THEME_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={themeSetting === option.value}
              className={`theme-option${themeSetting === option.value ? ' theme-option--active' : ''}`}
              onClick={() => handleThemeChange(option.value)}
            >
              {option.icon}
              <span className="theme-option__label">{option.label}</span>
              <span className="theme-option__description">{option.description}</span>
            </button>
          ))}
        </div>
      </section>

      {/* Assistant IA */}
      <section className="card settings-card" aria-labelledby="settings-ai">
        <header className="settings-card__header">
          <Bot size={18} aria-hidden="true" />
          <div>
            <h3 id="settings-ai">Assistant IA (optionnel)</h3>
            <p>
              Utilisez un modèle local gratuit (Ollama) ou votre propre clé API (BYOK). Aucune donnée n'est
              envoyée sans votre action.
            </p>
          </div>
        </header>

        <div className="form-stack">
          <label className="field">
            <span className="field__label">Fournisseur</span>
            <select
              className="select"
              value={provider}
              onChange={(event) => handleProviderChange(event.target.value as AiProvider)}
            >
              <option value="none">Aucun (assistant désactivé)</option>
              <option value="ollama">Ollama (modèle local, gratuit)</option>
              <option value="openai-compatible">Compatible OpenAI (clé API personnelle)</option>
            </select>
          </label>

          {provider === 'ollama' ? (
            <>
              <p className="settings-note">
                Prérequis : Ollama installé et démarré sur votre machine (commande <code>ollama serve</code>),
                puis un modèle téléchargé (par exemple <code>ollama pull llama3.2</code>).
                {isWeb ? (
                  <>
                    {' '}
                    Dans le navigateur, autorisez aussi l'origine du site :{' '}
                    <code>OLLAMA_ORIGINS=https://ck526438-lgtm.github.io ollama serve</code>.
                  </>
                ) : null}
              </p>
              <div className="field-row">
                <label className="field">
                  <span className="field__label">Adresse du serveur Ollama</span>
                  <input
                    className="input"
                    value={baseUrl}
                    onChange={(event) => setBaseUrl(event.target.value)}
                    placeholder="http://127.0.0.1:11434"
                  />
                </label>
                <label className="field">
                  <span className="field__label">Modèle</span>
                  <input
                    className="input"
                    value={model}
                    onChange={(event) => setModel(event.target.value)}
                    placeholder="ex. llama3.2"
                  />
                </label>
              </div>
            </>
          ) : null}

          {provider === 'openai-compatible' ? (
            <>
              <div className="field-row">
                <label className="field">
                  <span className="field__label">Adresse du fournisseur (HTTPS)</span>
                  <input
                    className="input"
                    value={baseUrl}
                    onChange={(event) => setBaseUrl(event.target.value)}
                    placeholder="https://api.openai.com/v1"
                  />
                </label>
                <label className="field">
                  <span className="field__label">Modèle</span>
                  <input
                    className="input"
                    value={model}
                    onChange={(event) => setModel(event.target.value)}
                    placeholder="gpt-4o-mini"
                  />
                </label>
              </div>

              <div className="key-field">
                <label className="field">
                  <span className="field__label">Clé API (BYOK)</span>
                  <input
                    className="input"
                    type="password"
                    autoComplete="off"
                    value={apiKeyInput}
                    onChange={(event) => setApiKeyInput(event.target.value)}
                    placeholder={hasApiKey ? '•••••••••••• (clé enregistrée)' : 'Saisissez votre clé API'}
                  />
                </label>
                <div className="key-field__actions">
                  <Button
                    icon={<KeyRound size={15} aria-hidden="true" />}
                    loading={savingKey}
                    onClick={() => void handleSaveKey()}
                  >
                    Enregistrer la clé
                  </Button>
                  {hasApiKey ? (
                    <Button variant="ghost" onClick={() => void handleClearKey()}>
                      Supprimer la clé
                    </Button>
                  ) : null}
                </div>
                <p className="settings-note">
                  {isWeb
                    ? hasApiKey
                      ? "Une clé est enregistrée dans le stockage local de ce navigateur (non chiffrée). Elle n'est envoyée qu'au fournisseur lors de vos requêtes. N'utilisez pas cette version sur un ordinateur partagé."
                      : "La clé serait enregistrée dans le stockage local de ce navigateur (non chiffrée) et n'envoyée qu'au fournisseur lors de vos requêtes. N'utilisez pas cette version sur un ordinateur partagé."
                    : hasApiKey
                      ? "Une clé est enregistrée, chiffrée par le système (DPAPI). Elle reste sur cet appareil et n'est envoyée qu'au fournisseur lors de vos requêtes. Elle n'apparaît jamais en clair."
                      : "Aucune clé n'est enregistrée. La clé est chiffrée par le système (DPAPI), reste sur cet appareil et n'est envoyée qu'au fournisseur lors de vos requêtes. Elle n'apparaît jamais en clair."}
                </p>
              </div>
            </>
          ) : null}

          {provider === 'none' ? (
            <p className="settings-note">
              L'assistant est désactivé. Toutes les autres fonctionnalités de CODUNK PRO restent disponibles
              hors ligne.
            </p>
          ) : null}

          <div className="settings-actions">
            <Button
              variant="primary"
              icon={<Save size={15} aria-hidden="true" />}
              loading={savingAi}
              onClick={() => void handleSaveAi()}
            >
              Enregistrer les paramètres IA
            </Button>
            <Button
              icon={<RefreshCw size={15} aria-hidden="true" />}
              loading={testing}
              disabled={provider === 'none'}
              onClick={() => void handleTestConnection()}
            >
              Tester la connexion
            </Button>
          </div>

          {testResult ? (
            <div className={`result-box ${testResult.ok ? 'result-box--success' : 'result-box--error'}`} role="status">
              {testResult.ok ? (
                <CheckCircle2 size={18} aria-hidden="true" />
              ) : (
                <XCircle size={18} aria-hidden="true" />
              )}
              <span>{testResult.message}</span>
            </div>
          ) : null}
        </div>
      </section>

      {/* Données */}
      <section className="card settings-card" aria-labelledby="settings-data">
        <header className="settings-card__header">
          <Database size={18} aria-hidden="true" />
          <div>
            <h3 id="settings-data">Vos données</h3>
            <p>
              {isWeb
                ? "Tout est stocké localement dans le stockage de ce navigateur (localStorage). Exportez, importez ou sauvegardez vos données quand vous le souhaitez."
                : "Tout est stocké localement dans une base SQLite. Exportez, importez ou sauvegardez vos données quand vous le souhaitez."}
            </p>
          </div>
        </header>
        <div className="settings-actions">
          <Button
            icon={<Download size={15} aria-hidden="true" />}
            loading={dataAction === 'export'}
            disabled={dataAction !== null && dataAction !== 'export'}
            onClick={() => void handleExport()}
          >
            Exporter en JSON
          </Button>
          <Button
            icon={<Upload size={15} aria-hidden="true" />}
            disabled={dataAction !== null}
            onClick={() => setImportConfirmOpen(true)}
          >
            Importer un JSON
          </Button>
          <Button
            icon={<HardDrive size={15} aria-hidden="true" />}
            loading={dataAction === 'backup'}
            disabled={dataAction !== null && dataAction !== 'backup'}
            onClick={() => void handleBackup()}
          >
            {isWeb ? 'Sauvegarder (JSON complet)' : 'Sauvegarder la base (.db)'}
          </Button>
        </div>
        <p className="settings-note">
          L'export JSON contient vos notes, vos tâches et vos paramètres (jamais la clé API). L'import
          remplace les notes et tâches actuelles.
        </p>
      </section>

      {/* À propos */}
      <section className="card settings-card" aria-labelledby="settings-about">
        <header className="settings-card__header">
          <ShieldCheck size={18} aria-hidden="true" />
          <div>
            <h3 id="settings-about">À propos</h3>
            <p>Gratuit pour toujours : aucun abonnement, aucune clé de licence, aucune télémétrie.</p>
          </div>
        </header>
        <dl className="about-grid">
          <div>
            <dt>Application</dt>
            <dd>CODUNK PRO {appInfo?.version ?? ''}</dd>
          </div>
          <div>
            <dt>Licence</dt>
            <dd>{appInfo?.license ?? 'MIT'} — logiciel libre et open source</dd>
          </div>
          <div>
            <dt>{isWeb ? 'Stockage local' : 'Base de données locale'}</dt>
            <dd>
              <code>{appInfo?.dbPath ?? '—'}</code>
            </dd>
          </div>
          <div>
            <dt>Code source</dt>
            <dd>
              <a href={REPO_URL} target="_blank" rel="noreferrer">
                github.com/ck526438-lgtm/codunk-pro
              </a>
            </dd>
          </div>
        </dl>
      </section>

      <ConfirmDialog
        open={importConfirmOpen}
        title="Importer des données ?"
        description="L'import remplacera toutes les notes et tâches actuelles par le contenu du fichier choisi. Cette action est irréversible : pensez à exporter vos données avant de continuer."
        confirmLabel="Choisir un fichier et importer"
        danger
        busy={dataAction === 'import'}
        onConfirm={() => void handleImport()}
        onCancel={() => setImportConfirmOpen(false)}
      />
    </div>
  )
}
