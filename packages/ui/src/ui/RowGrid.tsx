import { Text } from '@mantine/core'
import { type ReactNode, useMemo } from 'react'
import {
  type Column,
  DataGrid,
  type RenderEditCellContentProps,
  type SortColumn,
} from 'react-data-grid'
import { type Arranged, reordered, resized } from './arrange.ts'
import { wordsOf } from './words.ts'

/** A column of rows: its name, what a cell of it is drawn as, and whether it may be written. */
export interface RowColumn<Row> {
  key: string
  name: string
  renderCell: (row: Row) => ReactNode
  /** Whether a cell of it is written in place, and with what. */
  editable?: boolean
  renderEditCell?: (props: RenderEditCellContentProps<Row>) => ReactNode
  /** A class of the cell, for a rule in `theme.css` to draw it: a staged value, say. */
  cellClass?: (row: Row) => string | undefined
}

/** How tall a row is, and how near the end of what is drawn the reader is. */
const ROW = 36
const NEAR = 80

/**
 * The grid of rows, whichever rows they are: a table's, read as the reader comes to its
 * end, or rows already read — a statement's answer, the objects of a schema. What is the
 * same for all of them is held here: which columns the arrangement shows and how wide, how
 * they are sorted, resized, reordered and copied, what an empty grid says, and when the
 * reader has come to the end of it. What differs — how a cell is drawn, whether it may be
 * written, what stands at the start of a row — is the caller's.
 */
export function RowGrid<Row>(props: {
  label: string
  columns: RowColumn<Row>[]
  /** The arrangement: which of the columns are shown, how wide, and which stay put. */
  arrangement: Arranged[]
  onArrange: (next: Arranged[]) => void
  /** What the rows are sorted by: a column's name, or its name after `-` for the other way. */
  sort: string[]
  onSort: (next: string[]) => void
  rows: readonly Row[]
  getRowKey: (row: Row) => string
  /** What a grid with no rows says. */
  empty: string
  /** Columns of their own at the start of every row: the choice of rows, a row's buttons. */
  leading?: Column<Row>[]
  selected?: ReadonlySet<string>
  onSelect?: (next: Set<string>) => void
  /** A row clicked anywhere but its links and buttons. */
  onOpen?: (row: Row) => void
  /** Takes the height its parent has left, rather than its rows' up to a screenful. */
  fill?: boolean
  /** What a grid whose cells may be written in place is told: the writes, the fill, the paste. */
  edit?: Pick<React.ComponentProps<typeof DataGrid<Row>>, 'onRowsChange' | 'onFill' | 'onCellPaste'>
  /** When the reader has come to the end of what is drawn: more of the rows are read. */
  onEnd?: () => void
}) {
  const { arrangement, leading } = props
  const columns = useMemo<Column<Row>[]>(() => {
    const byKey = new Map(props.columns.map((c) => [c.key, c]))
    const drawn = arrangement.flatMap((a) => {
      const c = byKey.get(a.column)
      if (!c || a.hidden) return []
      return [
        {
          key: c.key,
          name: c.name,
          width: a.width,
          frozen: a.frozen,
          resizable: true,
          sortable: true,
          draggable: true,
          editable: c.editable,
          renderEditCell: c.renderEditCell,
          cellClass: c.cellClass,
          renderCell: ({ row }: { row: Row }) => c.renderCell(row),
        } satisfies Column<Row>,
      ]
    })
    return [...(leading ?? []), ...drawn]
  }, [props.columns, arrangement, leading])
  const sortColumns: SortColumn[] = props.sort.map((s) => ({
    columnKey: s.replace(/^-/, ''),
    direction: s.startsWith('-') ? 'DESC' : 'ASC',
  }))
  return (
    <DataGrid
      aria-label={props.label}
      columns={columns}
      rows={props.rows}
      getRowKey={props.getRowKey}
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
      selectedRows={props.selected}
      onSelectedRowsChange={(next) => props.onSelect?.(next as Set<string>)}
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
      onColumnResize={(column, width) => props.onArrange(resized(arrangement, column.key, width))}
      onColumnsReorder={(from, to) => props.onArrange(reordered(arrangement, from, to))}
      onScroll={(event) => {
        const el = event.currentTarget
        if (el.scrollTop + el.clientHeight >= el.scrollHeight - NEAR) props.onEnd?.()
      }}
      {...props.edit}
    />
  )
}
