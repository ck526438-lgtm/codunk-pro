export type ErrorCode =
  | 'VALIDATION'
  | 'NOT_FOUND'
  | 'DB_ERROR'
  | 'AI_NOT_CONFIGURED'
  | 'AI_INVALID_URL'
  | 'AI_REQUEST_FAILED'
  | 'AI_CANCELLED'
  | 'SECRET_STORE_UNAVAILABLE'
  | 'FILE_ERROR'
  | 'IMPORT_INVALID'
  | 'UNKNOWN'

/** Erreur applicative avec code stable et message destiné à l'utilisateur (en français). */
export class AppError extends Error {
  readonly code: ErrorCode

  constructor(code: ErrorCode, message: string) {
    super(message)
    this.name = 'AppError'
    this.code = code
  }
}

export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error
  if (error instanceof Error) {
    // Message brut uniquement en dernier recours, pour ne jamais masquer une panne.
    return new AppError('UNKNOWN', `Une erreur inattendue est survenue : ${error.message}`)
  }
  return new AppError('UNKNOWN', 'Une erreur inattendue est survenue.')
}

/** Extrait un message lisible depuis une erreur inconnue (côté renderer). */
export function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message
  if (typeof error === 'string' && error) return error
  return 'Une erreur inattendue est survenue.'
}
