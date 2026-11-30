/** @jsxImportSource react */
import {
  type CalculatedColumn,
  type CellKeyboardEvent,
  type CellMouseArgs,
  type ColumnWidths,
  DataGrid,
  type DataGridHandle,
  type RowsChangeData,
} from 'react-data-grid'
import { useRef } from 'react'
import 'react-data-grid/lib/styles.css'
import { CellMenu, useCellMenu } from './CellMenu.tsx'
import { gridColumns } from './GridColumns.tsx'
import { useGridRange } from './GridRange.ts'
import type { Group, Slot } from './slot.ts'
import { type GridTools, readMore } from './tools.ts'

export type { Column } from './column.ts'
export type { Group, Slot } from './slot.ts'
import type { Column } from './column.ts'

export function Grid<Row>(
  props: GridTools<Row> & {
    columns: Column<Row>[]
    rows: Row[]
    /** The groups the rows are gathered into, as PostgreSQL counts them. */
    groups?: Group[]
    /** The group that is open: its rows are the rows given, and the rest are closed. */
    openGroup?: string | null
    /** A group is opened, or closed again. */
    onGroup?(group: Group): void
    getKey(row: Row): string
    onOpen?(row: Row): void
    /** A cell is edited: the change is staged, and nothing is written. */
    onEdit?(row: Row, column: string, value: unknown): void
    /** The columns' widths, as the reader has dragged them. */
    widths?: ColumnWidths
    onWidths?(widths: ColumnWidths): void
    /** The reader has dragged a column to another place. */
    onReorder?(source: string, target: string): void
    /** A row is opened in place: its own panel stands under the grid. */
    onExpand?(row: Row): void
    /** The row's number, in the gutter at its left: the gutter is the row's handle. */
    gutter?: boolean
    /** The rows that are chosen, and how the choice is changed. */
    selected?: ReadonlySet<string>
    onSelect?(ids: ReadonlySet<string>): void
    rowHeight?: number
  }
) {
  const groups = props.groups ?? []
  // The rows as they are shown: a head for each group, and the open group's own rows.
  const slots: Slot<Row>[] = []
  /** The row each slot holds, by the slot's own number: the head of a group holds none. */
  const held: number[] = []
  let at = 0
  let rowAt = 0
  // The line of a new row: the row being made, or the place to make one. It is the
  // first line of the grid, so that it is always in sight.
  if (props.fresh) {
    slots.push({ row: props.fresh, at: 0, fresh: true })
    held.push(-1)
  } else if (props.onNew) {
    slots.push({ new: true, at: 0 })
    held.push(-1)
  }
  for (const group of groups) {
    slots.push({ group, at: 0 })
    held.push(-1)
    if (group.key !== props.openGroup) continue
    for (const row of props.rows) {
      slots.push({ row, at: ++at })
      held.push(rowAt++)
    }
  }
  if (!groups.length)
    for (const row of props.rows) {
      slots.push({ row, at: ++at })
      held.push(rowAt++)
    }
  // The picker: the column that chooses rows, at the left of the grid.
  // The first column that holds a row's own: the head of a group is drawn there. The
  // gutter and the picker are not a row's own: they hold its number and its choice.
  const first = (props.gutter ? 1 : 0) + (props.onSelect ? 1 : 0)
  const columns = gridColumns<Row>({
    columns: props.columns,
    rows: slots,
    first,
    gutter: props.gutter,
    getKey: props.getKey,
    onOpen: props.onOpen,
    onGroup: props.onGroup,
    openGroup: props.openGroup,
    selected: props.selected,
    onSelect: props.onSelect,
  })
  // The range: a rectangle of cells, copied and pasted. The grid holds none of it, and
  // the kit draws it.
  const grid = useRef<DataGridHandle | null>(null)
  const wrap = useRef<HTMLDivElement>(null)
  /** The cell of the grid, as the element it is: the menu stands under it. */
  const cellAt = (rowIdx: number, idx: number) =>
    wrap.current?.querySelector<HTMLElement>(`[data-at="${rowIdx}:${idx}"]`) ?? null
  // The menu of a cell: which cell holds it open.
  const cell = useCellMenu<Row>({
    of: (rowIdx, idx) => {
      const slot = slots[rowIdx]
      if (!slot || 'group' in slot || 'new' in slot) return null
      const column = props.columns[idx - first]
      if (!column || !props.menu) return null
      return { row: slot.row, column: column.key }
    },
    at: cellAt,
    items: (row, column) => props.menu?.(row, column) ?? [],
  })
  const range = useGridRange<Row, Slot<Row>>({
    grid,
    enabled: !!props.range,
    rows: props.rows,
    held,
    columns: props.columns,
    first,
    count: slots.length,
    write: (cells) => props.range?.write(cells),
  })
  const shared = {
    columns,
    rows: slots,
    getRowKey: (row: Slot<Row>) => {
      if ('group' in row) return `group:${row.group.key}`
      if ('new' in row) return 'new'
      return row.fresh ? 'made' : props.getKey(row.row)
    },
    rowHeight: props.rowHeight ?? 40,
    headerRowHeight: props.rowHeight ?? 40,
    defaultColumnOptions: { resizable: true, sortable: true, draggable: true },
    'aria-label': 'Rows',
    // The rows are read in windows: the reader scrolls towards the end of them.
    onScroll: (event: { currentTarget: HTMLElement }) => readMore(event, props.onMore),
    // The line of a new row is not a row of the table: it is marked as its own.
    rowClass: (row: Slot<Row>) => ('new' in row ? 'kit-newrow' : undefined),
    columnWidths: props.widths,
    onColumnWidthsChange: (widths: ColumnWidths) => props.onWidths?.(widths),
    onColumnResize: (column: CalculatedColumn<Slot<Row>>, width: number) => {
      const widths = new Map(props.widths ?? [])
      widths.set(column.key, { type: 'resized', width })
      props.onWidths?.(widths)
    },
    onColumnsReorder: (source: string, target: string) => props.onReorder?.(source, target),
    onCellClick: (args: CellMouseArgs<Slot<Row>>) => {
      // The head of a group opens the group, and nothing else.
      if ('group' in args.row) return
      // The line of a new row makes one.
      if ('new' in args.row) {
        props.onNew?.()
        return
      }
      // A cell that cannot be edited opens the row in place; one that can is edited.
      if (args.column.key === '#' || args.column.key === '#pick' || args.column.editable) return
      props.onExpand?.(args.row.row)
    },
    onRowsChange: (rows: Slot<Row>[], data: RowsChangeData<Slot<Row>>) => {
      const column = data.column.key
      for (const index of data.indexes) {
        const row = rows[index]
        if (!row || 'group' in row || 'new' in row) continue
        props.onEdit?.(row.row, column, (row.row as Record<string, unknown>)[column])
      }
    },
    // The range: the keys that extend it, the mouse that chooses it, and the cell that
    // draws it. The cell's own menu opens with the key that opens a menu everywhere else.
    onCellKeyDown: (
      args: { mode: 'ACTIVE' | 'EDIT'; rowIdx: number; column?: { idx: number } },
      event: CellKeyboardEvent
    ) => {
      range.grid.onCellKeyDown(args, event)
      cell.onKeyDown(args, event)
    },
    onCellMouseDown: range.grid.onCellMouseDown,
    onActivePositionChange: range.grid.onActivePositionChange,
    // The cell's own menu: the browser's own context menu, or the key that opens a menu
    // everywhere else.
    onCellContextMenu: cell.onContextMenu,
    renderers: range.grid.renderers,
    className: 'rdg',
  }
  return (
    <div className="kit-grid" ref={wrap} {...range.wrapper}>
      <DataGrid ref={grid} {...shared} />
      {cell.menu ? (
        <CellMenu
          at={cell.menu.at}
          items={props.menu?.(cell.menu.row, cell.menu.column) ?? []}
          onClose={cell.close}
        />
      ) : null}
    </div>
  )
}
