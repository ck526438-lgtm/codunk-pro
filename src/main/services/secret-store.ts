import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { safeStorage } from 'electron'
import { AppError } from '@shared/errors'

export interface SecretStore {
  setApiKey(key: string): void
  getApiKey(): string | null
  clearApiKey(): void
  hasApiKey(): boolean
}

/**
 * Stocke la clé API (BYOK) chiffrée par l'OS via Electron safeStorage
 * (DPAPI sous Windows). La clé en clair ne quitte jamais ce module.
 */
export function createSecretStore(filePath: string): SecretStore {
  function ensureAvailable(): void {
    if (!safeStorage.isEncryptionAvailable()) {
      throw new AppError(
        'SECRET_STORE_UNAVAILABLE',
        "Le chiffrement sécurisé du système n'est pas disponible sur cet appareil : la clé API ne peut pas être enregistrée.",
      )
    }
  }

  function setApiKey(key: string): void {
    ensureAvailable()
    mkdirSync(dirname(filePath), { recursive: true })
    writeFileSync(filePath, safeStorage.encryptString(key), { mode: 0o600 })
  }

  function getApiKey(): string | null {
    if (!existsSync(filePath)) return null
    try {
      if (!safeStorage.isEncryptionAvailable()) return null
      const decrypted = safeStorage.decryptString(readFileSync(filePath))
      return decrypted.length > 0 ? decrypted : null
    } catch {
      // Fichier illisible ou chiffré par un autre utilisateur Windows : on l'ignore.
      return null
    }
  }

  function clearApiKey(): void {
    if (existsSync(filePath)) rmSync(filePath, { force: true })
  }

  function hasApiKey(): boolean {
    return getApiKey() !== null
  }

  return { setApiKey, getApiKey, clearApiKey, hasApiKey }
}
