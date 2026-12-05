import { Text } from '@mantine/core'
import { type ReactNode, useMemo } from 'react'
import { type Column, DataGrid, type SortColumn } from 'react-data-grid'
import type { Arranged } from '../data/Grid.tsx'
import { wordsOf } from '../data/records.ts'

/** A column of rows already read: its name, its heading, and how a cell of it is drawn. */
export interface RecordColumn<Row> {
  key: string
  title: string
  render?: (row: Row) => ReactNode
  /** What it is sorted and filtered by, where that is not the row's own field. */
  value?: (row: Row) => unknown
}

const ROW = 36

/** The grid of rows already read: the columns the arrangement shows, sorted as the reader asks. */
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
  const { arrangement, first } = props
  const columns = useMemo<Column<Row>[]>(() => {
    const byKey = new Map(props.columns.map((c) => [c.key, c]))
    const visible = arrangement.filter((a) => !a.hidden && byKey.has(a.column))
    const drawn: Column<Row>[] = visible.map((a, i) => {
      const c = byKey.get(a.column)!
      return {
        key: c.key,
        name: c.title,
        width: a.width,
        frozen: a.frozen,
        resizable: true,
        sortable: true,
        draggable: true,
        renderCell: ({ row }) => {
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
      }
    })
    const actions = props.actions
    return actions
      ? [
          {
            key: '__actions',
            name: '',
            width: actions.width,
            frozen: true,
            renderCell: ({ row }) => actions.render(row),
          },
          ...drawn,
        ]
      : drawn
  }, [props.columns, props.actions, props.nothing, arrangement, first])
  const sortColumns: SortColumn[] = props.sort.map((s) => ({
    columnKey: s.replace(/^-/, ''),
    direction: s.startsWith('-') ? 'DESC' : 'ASC',
  }))
  return (
    <DataGrid
      aria-label={props.label}
      columns={columns}
      rows={props.rows}
      getRowKey={props.rowKey}
      rowHeight={ROW}
      // As tall as its rows, up to a screenful; past that it scrolls on its own. A grid that
      // fills takes its parent's height from the style sheet instead.
      style={
        props.fill
          ? undefined
          : { blockSize: Math.min(ROW * (Math.max(props.rows.length, 2) + 1) + 2, 520) }
      }
      renderers={{
        noRowsFallback: (
          <Text size="sm" c="dimmed" p="xs" ta="center" className="records-empty">
            {props.empty}
          </Text>
        ),
      }}
      sortColumns={sortColumns}
      onSortColumnsChange={(next) =>
        props.onSort(next.map((c) => (c.direction === 'DESC' ? `-${c.columnKey}` : c.columnKey)))
      }
      onCellClick={({ row }, event) => {
        // The row's own link and its buttons answer for themselves.
        if (!props.onOpen || (event.target as Element).closest('a, button')) return
        props.onOpen(row)
      }}
      onCellCopy={({ row, column }, event) => {
        event.clipboardData.setData(
          'text/plain',
          wordsOf((row as Record<string, unknown>)[column.key])
        )
        event.preventDefault()
      }}
      onColumnResize={(column, width) =>
        props.onArrange(
          arrangement.map((a) => (a.column === column.key ? { ...a, width: Math.round(width) } : a))
        )
      }
      onColumnsReorder={(from, to) => {
        const next = [...arrangement]
        const a = next.findIndex((x) => x.column === from)
        const b = next.findIndex((x) => x.column === to)
        if (a < 0 || b < 0) return
        next.splice(b, 0, ...next.splice(a, 1))
        props.onArrange(next)
      }}
    />
  )
}
