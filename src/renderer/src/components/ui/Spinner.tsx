import type { JSX } from 'react'
import { Loader2 } from 'lucide-react'

export function Spinner({ label = 'Chargement…' }: { label?: string }): JSX.Element {
  return (
    <div className="spinner" role="status" aria-live="polite">
      <Loader2 size={22} className="spin" aria-hidden="true" />
      <span>{label}</span>
    </div>
  )
}
