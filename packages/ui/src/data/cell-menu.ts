import type { ColumnInfo } from '@platform/core'
import { text } from './staging.ts'

/**
 * The menu of a cell: the value it holds in PostgreSQL's own words, and what may be
 * done to it. A value that is not written is nothing, and a value that is set to nothing
 * is not the same as an empty one: the reader says which they mean.
 */
export const cellMenu = (props: {
  row: Record<string, unknown>
  column: string
  /** The columns of the table, as the reader may write them. */
  columns: ColumnInfo[]
  /** The values staged for the row, if it holds any. */
  staged?: Readonly<Record<string, unknown>>
  /** The value is set to nothing, and the change is staged. */
  clear(): void
  /** The change staged for the cell is forgotten. */
  undo(): void
}) => {
  const raw = text(props.row[props.column]) ?? 'null'
  const mayWrite = props.columns.find((one) => one.name === props.column)?.can_update ?? false
  return [
    { said: `The raw value: ${raw}`, disabled: true },
    {
      said: 'Copy the value',
      onClick: () => void navigator.clipboard.writeText(raw).catch(() => undefined),
    },
    { said: 'Set to null', disabled: !mayWrite, onClick: props.clear },
    {
      said: 'Undo the change',
      disabled: !props.staged || !(props.column in props.staged),
      onClick: props.undo,
    },
  ]
}
