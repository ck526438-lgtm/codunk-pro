/**
 * Outils texte : fonctions pures, sans dépendance à Electron ni au DOM,
 * exécutées dans le renderer et couvertes par des tests unitaires.
 */

// --- JSON --------------------------------------------------------------------

export interface JsonResult {
  ok: boolean
  output: string
  error: string | null
}

function describeJsonError(error: unknown): string {
  const raw = error instanceof Error ? error.message : ''
  const lineCol = /line (\d+) column (\d+)/i.exec(raw)
  if (lineCol) {
    return `JSON invalide (ligne ${lineCol[1]}, colonne ${lineCol[2]}) : vérifiez les virgules, guillemets et accolades.`
  }
  const position = /position (\d+)/i.exec(raw)
  if (position) {
    return `JSON invalide (position ${position[1]}) : vérifiez les virgules, guillemets et accolades.`
  }
  return 'JSON invalide : vérifiez la syntaxe (virgules, guillemets, accolades).'
}

export function formatJson(input: string, indent = 2): JsonResult {
  const trimmed = input.trim()
  if (!trimmed) return { ok: false, output: '', error: 'Collez un contenu JSON à formater.' }
  try {
    const value: unknown = JSON.parse(trimmed)
    return { ok: true, output: JSON.stringify(value, null, indent), error: null }
  } catch (error) {
    return { ok: false, output: '', error: describeJsonError(error) }
  }
}

export function minifyJson(input: string): JsonResult {
  const trimmed = input.trim()
  if (!trimmed) return { ok: false, output: '', error: 'Collez un contenu JSON à minifier.' }
  try {
    const value: unknown = JSON.parse(trimmed)
    return { ok: true, output: JSON.stringify(value), error: null }
  } catch (error) {
    return { ok: false, output: '', error: describeJsonError(error) }
  }
}

// --- Base64 (UTF-8) ----------------------------------------------------------

export function encodeBase64(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let binary = ''
  const chunkSize = 0x8000
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize))
  }
  return btoa(binary)
}

export type Base64DecodeResult = { ok: true; output: string } | { ok: false; error: string }

export function decodeBase64(input: string): Base64DecodeResult {
  const cleaned = input.replace(/\s+/g, '')
  if (!cleaned) return { ok: false, error: 'Collez un texte encodé en Base64 à décoder.' }
  try {
    const binary = atob(cleaned)
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0))
    return { ok: true, output: new TextDecoder('utf-8', { fatal: true }).decode(bytes) }
  } catch {
    return { ok: false, error: 'Base64 invalide : le texte ne peut pas être décodé en UTF-8.' }
  }
}

// --- UUID --------------------------------------------------------------------

export const MAX_UUID_BATCH = 50

export function generateUuidV4(): string {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export function generateUuids(count: number): string[] {
  if (!Number.isInteger(count) || count < 1 || count > MAX_UUID_BATCH) {
    throw new RangeError(`Le nombre d'UUID doit être compris entre 1 et ${MAX_UUID_BATCH}.`)
  }
  return Array.from({ length: count }, () => generateUuidV4())
}

// --- Mots de passe -----------------------------------------------------------

export interface PasswordOptions {
  length: number
  lowercase: boolean
  uppercase: boolean
  digits: boolean
  symbols: boolean
}

export const PASSWORD_MIN_LENGTH = 8
export const PASSWORD_MAX_LENGTH = 128

const CHARSETS = {
  lowercase: 'abcdefghijklmnopqrstuvwxyz',
  uppercase: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  digits: '0123456789',
  symbols: '!@#$%^&*()-_=+[]{};:,.?/',
} as const

/** Entier aléatoire uniforme dans [0, maxExclusive[ via rejet (pas de biais modulo). */
export function secureRandomInt(maxExclusive: number): number {
  if (!Number.isInteger(maxExclusive) || maxExclusive <= 0) {
    throw new RangeError('Borne aléatoire invalide.')
  }
  const range = 0x1_0000_0000
  const limit = Math.floor(range / maxExclusive) * maxExclusive
  const buffer = new Uint32Array(1)
  for (;;) {
    crypto.getRandomValues(buffer)
    const value = buffer[0] ?? 0
    if (value < limit) return value % maxExclusive
  }
}

export function generatePassword(
  options: PasswordOptions,
  randomInt: (maxExclusive: number) => number = secureRandomInt,
): string {
  const length = Math.trunc(options.length)
  if (!Number.isInteger(length) || length < PASSWORD_MIN_LENGTH || length > PASSWORD_MAX_LENGTH) {
    throw new RangeError(
      `La longueur doit être comprise entre ${PASSWORD_MIN_LENGTH} et ${PASSWORD_MAX_LENGTH} caractères.`,
    )
  }
  const sets: string[] = []
  if (options.lowercase) sets.push(CHARSETS.lowercase)
  if (options.uppercase) sets.push(CHARSETS.uppercase)
  if (options.digits) sets.push(CHARSETS.digits)
  if (options.symbols) sets.push(CHARSETS.symbols)
  if (sets.length === 0) {
    throw new RangeError('Sélectionnez au moins un type de caractères.')
  }

  const pool = sets.join('')
  // Au moins un caractère de chaque catégorie sélectionnée.
  const chars: string[] = sets.map((set) => set.charAt(randomInt(set.length)))
  while (chars.length < length) chars.push(pool.charAt(randomInt(pool.length)))

  // Mélange de Fisher–Yates pour éviter que les caractères imposés restent en tête.
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    const current = chars[i] ?? ''
    chars[i] = chars[j] ?? ''
    chars[j] = current
  }
  return chars.join('')
}

export interface PasswordStrength {
  score: 0 | 1 | 2 | 3 | 4
  label: string
}

export function estimatePasswordStrength(password: string): PasswordStrength {
  if (!password) return { score: 0, label: 'Aucun' }
  let poolSize = 0
  if (/[a-z]/.test(password)) poolSize += 26
  if (/[A-Z]/.test(password)) poolSize += 26
  if (/[0-9]/.test(password)) poolSize += 10
  if (/[^a-zA-Z0-9]/.test(password)) poolSize += 32
  const entropyBits = password.length * Math.log2(Math.max(poolSize, 2))
  if (entropyBits < 40) return { score: 1, label: 'Faible' }
  if (entropyBits < 60) return { score: 2, label: 'Moyen' }
  if (entropyBits < 80) return { score: 3, label: 'Bon' }
  return { score: 4, label: 'Excellent' }
}

// --- Compteur de texte -------------------------------------------------------

export interface TextStats {
  words: number
  characters: number
  charactersNoSpaces: number
  sentences: number
  lines: number
  readingMinutes: number
}

const WORDS_PER_MINUTE = 200

export function countText(text: string): TextStats {
  const trimmed = text.trim()
  const words = trimmed ? trimmed.split(/\s+/).length : 0
  const sentences = trimmed
    ? trimmed.split(/[.!?…]+/).map((part) => part.trim()).filter((part) => part.length > 0).length
    : 0
  const lines = text.length === 0 ? 0 : text.split(/\r\n|\r|\n/).length
  return {
    words,
    characters: text.length,
    charactersNoSpaces: text.replace(/\s/g, '').length,
    sentences,
    lines,
    readingMinutes: words === 0 ? 0 : Math.max(1, Math.ceil(words / WORDS_PER_MINUTE)),
  }
}
