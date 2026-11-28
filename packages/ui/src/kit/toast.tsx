/** @jsxImportSource react */
import type { Sealed } from './sealed.ts'

/** A toast: said in a region that is read when it changes, and nothing more. */
export function Toast(props: Sealed & { said: string | null }) {
  return (
    <div role="status" aria-live="polite" className="kit-toast">
      {props.said ?? ''}
    </div>
  )
}
