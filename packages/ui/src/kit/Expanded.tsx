/** @jsxImportSource react */
import type { Column } from './Grid.tsx'
import { Button } from './controls.tsx'
import { Actions } from './Page.tsx'

/**
 * The expanded row: the row the reader opened, its fields as the table holds them. It
 * stands under the grid, and the reader steps through the rows of the page from it.
 */
export function Expanded<Row>(props: {
  columns: Column<Row>[]
  row: Row
  /** Which row of the page is held, and how many the page holds. */
  at: number
  total: number
  onStep(step: number): void
  onClose(): void
}) {
  const { columns, row } = props
  return (
    <section className="kit-expanded" aria-label="The expanded row">
      <div className="kit-expanded__fields">
        {columns.map((column) => (
          <p key={column.key} className="kit-expanded__field">
            <span className="kit-expanded__label">{column.name}</span>
            {column.cell(row)}
          </p>
        ))}
      </div>
      <Actions>
        <Button disabled={props.at === 0} onClick={() => props.onStep(-1)}>
          Previous
        </Button>
        <Button disabled={props.at >= props.total - 1} onClick={() => props.onStep(1)}>
          Next
        </Button>
        <Button onClick={props.onClose}>Close</Button>
        <span className="kit-note">
          {props.at + 1} of {props.total}
        </span>
      </Actions>
    </section>
  )
}
