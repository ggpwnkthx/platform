import type { Column } from './types.ts'
import type { Column as GridColumn } from '../kit/Grid.tsx'
import { kindOf } from '../data/staging.ts'

/**
 * The grid's columns: the columns the reader arranged, as the grid draws them. A cell is
 * drawn by the column's own type, and is editable when PostgreSQL says it may be written.
 */
export const gridColumns = (
  columns: Column[],
  shown: { name: string; width: number }[]
): GridColumn<Record<string, unknown>>[] =>
  shown.flatMap((one) => {
    const column = columns.find((candidate) => candidate.name === one.name)
    if (!column) return []
    return [
      {
        key: column.name,
        name: column.label,
        width: one.width,
        editable: kindOf(column.column!) === 'editable',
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
