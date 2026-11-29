import type { Column } from './types.ts'
import type { Column as GridColumn } from '../kit/Grid.tsx'
import { kindOf } from '../data/staging.ts'

/**
 * The grid's columns: the columns the reader arranged, as the grid draws them. A cell is
 * drawn by the column's own type, and is editable when PostgreSQL says it may be written.
 * A column the reader may read and not write carries a lock; one they may write and not
 * read is empty, and takes a value.
 */
export const gridColumns = (
  columns: Column[],
  shown: { name: string; width: number; pinned?: boolean }[]
): GridColumn<Record<string, unknown>>[] =>
  shown.flatMap((one) => {
    const column = columns.find((candidate) => candidate.name === one.name)
    if (!column) return []
    const kind = kindOf(column.column!)
    return [
      {
        key: column.name,
        name: column.label,
        width: one.width,
        // A column the reader pinned stays at the left, whatever is scrolled.
        pinned: one.pinned,
        // A column they may write is an input, whether or not they may read it back.
        editable: kind === 'editable' || kind === 'write-only',
        // A column they may read and not write is marked as such.
        locked: kind === 'read-only',
        text: (row: Record<string, unknown>) => String(row[column.name] ?? ''),
        cell: (row: Record<string, unknown>) =>
          column.type.cell({
            value: row[column.name],
            column,
            situation: 'list' as const,
            options: { ...(column.renderers[column.name] ?? {}) },
          }),
      },
    ]
  })
