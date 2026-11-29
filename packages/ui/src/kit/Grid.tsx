/** @jsxImportSource react */
import {
  type CalculatedColumn,
  type CellMouseArgs,
  type ColSpanArgs,
  type Column as GridColumn,
  type ColumnWidths,
  DataGrid,
  type RowsChangeData,
} from 'react-data-grid'
import type { ReactNode } from 'react'
import 'react-data-grid/lib/styles.css'
import { Editor } from './Editor.tsx'
import { Locked } from './icons.tsx'
import { GroupHead } from './GroupHead.tsx'
import { pickerColumn } from './Picker.tsx'
import type { Group, Slot } from './slot.ts'

export type { Group, Slot } from './slot.ts'
import { Gutter } from './Gutter.tsx'
import { Head } from './Head.tsx'

/**
 * The table of anything: a grid of rows and columns, drawn by the library and held by us.
 * The columns say what a cell says; the grid says nothing of its own.
 */
export interface Column<Row> {
  key: string
  name: string
  width?: number
  cell(row: Row): ReactNode
  /** The column's own text, for a card that names itself by it. */
  text?(row: Row): string
  /** Whether the cell may be edited: what PostgreSQL lets this person do with the column. */
  editable?: boolean
  /** Whether the column may be read and not written: the cell carries a lock. */
  locked?: boolean
  /** Whether the reader pinned the column: it stays at the left, whatever is scrolled. */
  pinned?: boolean
  /**
   * What the column's own menu may do: hide it, pin it, or sort by it. The menu is in
   * the column's head, where the reader looks for it.
   */
  menu?: { said: string; onClick(): void }[]
}

export function Grid<Row>(props: {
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
  /**
   * The row's number, in the gutter at its left. The gutter is the row's handle: it is
   * frozen, and the button in it opens the row.
   */
  gutter?: boolean
  /** The rows that are chosen, and how the choice is changed. */
  selected?: ReadonlySet<string>
  onSelect?(ids: ReadonlySet<string>): void
  rowHeight?: number
}) {
  const groups = props.groups ?? []
  // The rows as they are shown: a head for each group, and the open group's own rows
  // under the head of that group. A group that is closed shows nothing but its head.
  const slots: Slot<Row>[] = []
  let at = 0
  for (const group of groups) {
    slots.push({ group, at: 0 })
    if (group.key !== props.openGroup) continue
    for (const row of props.rows) slots.push({ row, at: ++at })
  }
  if (!groups.length) for (const row of props.rows) slots.push({ row, at: ++at })
  // The picker: the column that chooses rows, at the left of the grid.
  const picker = pickerColumn<Row>({
    rows: slots,
    keyOf: props.getKey,
    selected: props.selected,
    onSelect: props.onSelect,
  })
  // The first column that holds a row's own: the head of a group is drawn there. The
  // gutter and the picker are not a row's own: they hold its number and its choice.
  const first = (props.gutter ? 1 : 0) + (props.onSelect ? 1 : 0)
  // The gutter: the row's number, at the left of the grid.
  const gutter: GridColumn<Slot<Row>> = {
    key: '#',
    name: '#',
    width: 56,
    frozen: true,
    resizable: false,
    renderCell: ({ row, rowIdx }) =>
      'group' in row ? null : (
        <Gutter at={slots[rowIdx]?.at ?? 0} onOpen={() => props.onOpen?.(row.row)} />
      ),
  }
  const columns: GridColumn<Slot<Row>>[] = props.columns.map((column, index) => ({
    key: column.key,
    name: column.name,
    width: column.width,
    frozen: column.pinned ? ('start' as const) : (false as const),
    resizable: true,
    sortable: false,
    editable: !!column.editable,
    // The row is read again while the cell is edited: the edit is kept, not thrown away.
    editorOptions: { closeOnExternalRowChange: false },
    // The head of a group says what it is, and holds the width of the row beneath it.
    colSpan: (args: ColSpanArgs<Slot<Row>, unknown>) =>
      index === first && args.type === 'ROW' && 'group' in args.row ? props.columns.length : undefined,
    renderCell: ({ row }) => {
      if (!('group' in row))
        return (
          <>
            {column.cell(row.row)}
            {column.locked ? <Locked /> : null}
          </>
        )
      if (index !== first) return null
      return (
        <GroupHead
          name={row.group.key}
          count={row.group.count}
          open={row.group.key === props.openGroup}
          onOpen={() => props.onGroup?.(row.group)}
        />
      )
    },
    renderHeaderCell: column.menu?.length ? () => <Head column={column} /> : undefined,
    renderEditCell: column.editable
      ? (args) =>
          'group' in args.row ? null : (
            <Editor
              row={args.row.row}
              column={args.column}
              onChange={(row) => args.onRowChange({ ...args.row, row }, false)}
              onClose={args.onClose}
            />
          )
      : undefined,
  }))
  const shared = {
    columns: [
      ...(props.gutter ? [gutter] : []),
      ...(props.onSelect ? [picker] : []),
      ...columns,
    ],
    rows: slots,
    getRowKey: (row: Slot<Row>) =>
      'group' in row ? `group:${row.group.key}` : props.getKey(row.row),
    rowHeight: props.rowHeight ?? 40,
    headerRowHeight: props.rowHeight ?? 40,
    defaultColumnOptions: { resizable: true, sortable: true, draggable: true },
    'aria-label': 'Rows',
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
      // A cell that cannot be edited opens the row in place; one that can is edited.
      if (args.column.key === '#' || args.column.key === '#pick' || args.column.editable) return
      props.onExpand?.(args.row.row)
    },
    onRowsChange: (rows: Slot<Row>[], data: RowsChangeData<Slot<Row>>) => {
      const column = data.column.key
      for (const index of data.indexes) {
        const row = rows[index]
        if (!row || 'group' in row) continue
        props.onEdit?.(row.row, column, (row.row as Record<string, unknown>)[column])
      }
    },
    className: 'rdg',
  }
  return (
    <div className="kit-grid">
      <DataGrid {...shared} />
    </div>
  )
}
