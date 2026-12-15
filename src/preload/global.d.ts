import type { CodunkApi } from '@shared/types'

declare global {
  interface Window {
    codunk: CodunkApi
  }
}

export {}
