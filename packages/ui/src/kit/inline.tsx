/** @jsxImportSource react */
import type { ReactNode } from 'react'
import type { Sealed } from './sealed.ts'

/**
 * Words and things beside each other, in a line. The one way a site's own drawing may lay
 * things out: the kit draws the elements, and the site says what is in them.
 */
export function Inline(props: Sealed & { children: ReactNode; title?: string }) {
  return (
    <span className="kit-inline" title={props.title}>
      {props.children}
    </span>
  )
}
