import { kindOf } from '../data/staging.ts'
import { ReadOnly } from '../kit/controls.tsx'
import type { Column } from './types.ts'

/**
 * The field of a column in a row's form, as the reader may meet it: a column they may read
 * and not write is its value with a lock, one they may write and not read is an empty
 * input, and the rest is the column's own input.
 */
export function fieldOf(props: {
  column: Column
  /** What the form holds of it, and what PostgreSQL gave the reader to read. */
  value: unknown
  /** The row the form is of: a row made in a field is linked to it. */
  row?: Record<string, unknown>
  /** The table the row is of, where the form knows it. */
  table?: string
  schema?: string
  set(value: unknown): void
}) {
  const { column } = props
  const kind = column.column ? kindOf(column.column) : 'editable'
  if (kind === 'read-only')
    return (
      <ReadOnly
        label={column.label}
        value={column.type.cell({
          value: props.value,
          column,
          situation: 'row',
          options: { ...(column.renderers[column.name] ?? {}) },
        })}
      />
    )
  return column.type.input({
    column,
    label: column.label,
    // A column they may write and not read holds nothing for them: it is an empty input.
    value: kind === 'write-only' ? null : props.value,
    set: props.set,
    parent: {
      id: String(props.row?.id ?? ''),
      version: props.row?.version as number | string | undefined,
      schema: props.schema,
      table: props.table,
    },
  })
}
