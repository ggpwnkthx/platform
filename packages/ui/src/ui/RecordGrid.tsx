import { Text } from '@mantine/core'
import { type ReactNode, useMemo } from 'react'
import type { Column } from 'react-data-grid'
import type { Arranged } from './arrange.ts'
import { RowGrid, type RowColumn } from './RowGrid.tsx'
import { wordsOf } from './words.ts'

/** A column of rows already read: its name, its heading, and how a cell of it is drawn. */
export interface RecordColumn<Row> {
  key: string
  title: string
  render?: (row: Row) => ReactNode
  /** What it is sorted and filtered by, where that is not the row's own field. */
  value?: (row: Row) => unknown
}

/**
 * The grid of rows already read: the columns the arrangement shows, sorted as the reader
 * asks. The first cell of a row that has a page of its own is a real link, and the buttons
 * of a row stand at its start.
 */
export function RecordGrid<Row>(props: {
  label: string
  columns: RecordColumn<Row>[]
  rows: readonly Row[]
  rowKey: (row: Row) => string
  first?: (row: Row, content: ReactNode) => ReactNode
  onOpen?: (row: Row) => void
  actions?: { width: number; render: (row: Row) => ReactNode }
  nothing?: string
  empty: string
  arrangement: Arranged[]
  onArrange: (next: Arranged[]) => void
  sort: string[]
  onSort: (sort: string[]) => void
  fill?: boolean
}) {
  const { first, actions } = props
  const columns = useMemo<RowColumn<Row>[]>(
    () =>
      props.columns.map((c, i) => ({
        key: c.key,
        name: c.title,
        renderCell: (row: Row) => {
          const value = (row as Record<string, unknown>)[c.key]
          const content =
            c.render?.(row) ??
            (value === null || value === undefined ? (
              <Text span c="dimmed" size="sm">
                {props.nothing ?? '—'}
              </Text>
            ) : (
              wordsOf(value)
            ))
          return i === 0 && first ? first(row, content) : content
        },
      })),
    [props.columns, props.nothing, first]
  )
  const leading = useMemo<Column<Row>[]>(
    () =>
      actions
        ? [
            {
              key: '__actions',
              name: '',
              width: actions.width,
              frozen: true,
              renderCell: ({ row }) => actions.render(row),
            },
          ]
        : [],
    [actions]
  )
  return (
    <RowGrid
      label={props.label}
      columns={columns}
      leading={leading}
      rows={props.rows}
      getRowKey={props.rowKey}
      empty={props.empty}
      arrangement={props.arrangement}
      onArrange={props.onArrange}
      sort={props.sort}
      onSort={props.onSort}
      onOpen={props.onOpen}
      openOnClick
      fill={props.fill}
    />
  )
}
