import type { Column } from './types.ts'
import type { Column as GridColumn } from '../kit/Grid.tsx'
import { kindOf } from '../data/staging.ts'
import type { View } from '../data/view.ts'

/**
 * What may be done to a column from its own menu: the rows are filtered by it, it is
 * changed in the model, or it is taken away. Each is offered only when it may be done.
 */
export interface ColumnActions {
  /** The rows are filtered by this column: the filter opens on it. */
  onFilter?(column: string): void
  /** The column is changed: its own place in the model opens on it. */
  onAlter?(column: string): void
  /** The column is taken away: the statement is shown first. */
  onDrop?(column: string): void
  /** Whether the links of a column may be written: the join table is the reader's to write. */
  mayLink?(column: Column): boolean
}

/**
 * The grid's columns: the columns the reader arranged, as the grid draws them. A cell is
 * drawn by the column's own type, and is editable when PostgreSQL says it may be written.
 * A column the reader may read and not write carries a lock; one they may write and not
 * read is empty, and takes a value.
 */
export const gridColumns = (
  columns: Column[],
  shown: { name: string; width: number; pinned?: boolean }[],
  /** The arrangement is changed: a column is hidden, pinned, or sorted by. */
  onChange?: (change: Partial<View>) => void,
  /** What may be done to a column from its own menu. */
  actions?: ColumnActions
): GridColumn<Record<string, unknown>>[] =>
  shown.flatMap((one) => {
    const column = columns.find((candidate) => candidate.name === one.name)
    if (!column) return []
    const kind = column.column ? kindOf(column.column) : 'editable'
    // The links of a row are written in another table: the reader may write them only
    // when they may write that table.
    const mayLink = column.link?.kind === 'links' && actions?.mayLink?.(column) === true
    const change = (change: Partial<View['columns'][number]>) =>
      onChange?.({
        columns: (shown as View['columns']).map((each) =>
          each.name === one.name ? { ...each, ...change } : each
        ),
      })
    return [
      {
        key: column.name,
        name: column.label,
        width: one.width,
        // A column they may write is an input, whether or not they may read it back.
        editable: kind === 'editable' || kind === 'write-only' || mayLink,
        // A column they may read and not write is marked as such.
        locked: kind === 'read-only' && !mayLink,
        // The links of a row are chosen in the cell, by the type's own editor.
        edit: mayLink ? (props) => column.type.edit?.({ ...props, column }) : undefined,
        pinned: one.pinned,
        // The column's own menu: what may be done to it, where the reader looks for it.
        menu: [
          {
            said: 'Hide this column',
            onClick: () => change({ hidden: true }),
          },
          {
            said: 'Sort by this column',
            onClick: () => onChange?.({ sort: [`-${column.name}`] }),
          },
          ...(actions?.onFilter
            ? [
                {
                  said: 'Filter by this column',
                  onClick: () => actions.onFilter?.(column.name),
                },
              ]
            : []),
          ...(actions?.onAlter
            ? [
                {
                  said: 'Alter this column',
                  onClick: () => actions.onAlter?.(column.name),
                },
              ]
            : []),
          ...(actions?.onDrop
            ? [
                {
                  said: 'Drop this column',
                  onClick: () => actions.onDrop?.(column.name),
                },
              ]
            : []),
        ],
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
