import { useState } from 'react'
import type { Column } from '../columns/types.ts'
import { Button } from '../kit/controls.tsx'
import { Selection as Bar } from '../kit/Selection.tsx'
import { EditTogether } from './EditTogether.tsx'

/**
 * The bar of the chosen rows: how many there are, and what may be done to them. The rows
 * chosen are taken away when the statement that does it is run, and they may be changed
 * together: one value, on every row that does not hold it yet.
 */
export function Selection(props: {
  count: number
  /** The columns that may be written, as the catalog holds them. */
  columns: Column[]
  /** The rows chosen are taken away: the statement is shown first. */
  onTake(): void
  /** The rows chosen are changed together: the change is staged, and shown first. */
  onChange(values: Record<string, unknown>): void
  /** The choice is forgotten, and nothing is taken away. */
  onClear(): void
}) {
  const [editing, setEditing] = useState(false)
  return (
    <>
      <Bar count={props.count}>
        <Button kind="danger" onClick={props.onTake}>
          Delete the chosen rows
        </Button>
        <Button onClick={() => setEditing(true)}>Change them together</Button>
        <Button onClick={props.onClear}>Choose nothing</Button>
      </Bar>
      <EditTogether
        open={editing}
        count={props.count}
        columns={props.columns}
        onClose={() => setEditing(false)}
        onChange={props.onChange}
      />
    </>
  )
}
