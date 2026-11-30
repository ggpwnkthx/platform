import type { Filter } from '@platform/core'
import type { Column } from '../columns/types.ts'
import { Dialog } from '../kit/dialog.tsx'
import { Filters } from './Filters.tsx'

/**
 * The filter of the rows: the conditions they are read by, in the groups of them. It is a
 * dialog of its own, and it stands beside the list's own controls, not inside them.
 */
export function ListFilters(props: {
  /** The columns the reader may read: only those may be filtered by. */
  columns: Column[]
  /** The conditions of the address. */
  filter: Filter
  /** The column the filter opens on, when the reader named one. */
  start?: string
  open: boolean
  onChange(filter: Filter): void
  onClose(): void
}) {
  return (
    <Dialog title="The rows are filtered by" open={props.open} onClose={props.onClose}>
      <Filters
        columns={props.columns.filter((one) => one.column && !one.relation)}
        filter={props.filter}
        start={props.start}
        onChange={props.onChange}
        onClose={props.onClose}
      />
    </Dialog>
  )
}
