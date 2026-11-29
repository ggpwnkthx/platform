/** @jsxImportSource react */
import type { Column } from './Grid.tsx'
import { Menu } from './menu.tsx'

/**
 * The head of a column: its name, and the menu of what may be done to it. The menu is
 * where the reader looks for it — in the column's own head.
 */
export function Head<Row>(props: { column: Column<Row> }) {
  return (
    <span className="kit-head">
      {props.column.name}
      <Menu label="More" aria={`More about ${props.column.name}`} items={props.column.menu!} />
    </span>
  )
}
