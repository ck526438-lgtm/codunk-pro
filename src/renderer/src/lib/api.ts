import type { CodunkApi } from '@shared/types'

/** API typée exposée par le preload (window.codunk). */
export function getApi(): CodunkApi {
  if (typeof window === 'undefined' || !window.codunk) {
    throw new Error("L'API CODUNK PRO n'est pas disponible. Lancez l'application via Electron.")
  }
  return window.codunk
}

export const api: CodunkApi = new Proxy({} as CodunkApi, {
  get(_target, property) {
    const instance = getApi() as unknown as Record<PropertyKey, unknown>
    return instance[property]
  },
})
