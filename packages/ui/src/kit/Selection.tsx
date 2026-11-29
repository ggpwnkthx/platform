/** @jsxImportSource react */
import type { ReactNode } from 'react'

/**
 * The bar of the chosen rows: how many there are, and what may be done to them. It stands
 * above the grid, and it is there only while a row is chosen.
 */
export function Selection(props: { count: number; children?: ReactNode }) {
  return (
    <div className="kit-selection" role="group" aria-label="The chosen rows">
      <span className="kit-selection__count">{props.count} chosen</span>
      {props.children}
    </div>
  )
}
