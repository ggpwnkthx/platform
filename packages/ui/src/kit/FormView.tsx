/** @jsxImportSource react */
import type { Column } from './Grid.tsx'
import { Button } from './controls.tsx'
import { Actions } from './Page.tsx'

/**
 * A form: one row at a time, its columns as the table holds them. The reader steps through
 * the rows the page holds; where they are is in the address, as a page is.
 */
export function FormView<Row>(props: {
  columns: Column<Row>[]
  rows: Row[]
  /** Which row of the page is held. */
  at: number
  onStep(step: number): void
}) {
  const { columns, rows } = props
  const row = rows[props.at]
  if (!row) return <p className="kit-note">No rows on this page.</p>
  return (
    <div className="kit-formview">
      <div className="kit-formview__fields">
        {columns.map((column) => (
          <p key={column.key} className="kit-formview__field">
            <span className="kit-formview__label">{column.name}</span>
            {column.cell(row)}
          </p>
        ))}
      </div>
      <Actions>
        <Button disabled={props.at === 0} onClick={() => props.onStep(-1)}>
          Previous
        </Button>
        <Button disabled={props.at >= rows.length - 1} onClick={() => props.onStep(1)}>
          Next
        </Button>
        <span className="kit-note">
          {props.at + 1} of {rows.length}
        </span>
      </Actions>
    </div>
  )
}
